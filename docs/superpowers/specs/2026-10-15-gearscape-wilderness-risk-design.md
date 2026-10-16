# GearScape 2.0 — Wilderness risk in the Setup Advisor

Design amendment. Date: 2026-10-15. Branch: `rebuild/account-helper`.

This document amends the Setup Advisor amendment, `docs/superpowers/specs/2026-10-13-gearscape-setup-advisor-design.md` ("the amendment"), which amends the base spec. For a Wilderness activity (section 3) this document wins where the two disagree; everywhere else the amendment stands. A section written as "§8.3" is a section of the amendment, a section written as "section 5" is a section of this document.

**How it came about.** A second designer wrote it as a proposal on 2026-10-13 and verified it on the saved data; its section 11 asked the project lead for ten decisions. The lead's rulings of 2026-10-15 (`E:\Koding\gearscape-saved-2a\wilderness\RULINGS.md`) are folded in: where the proposal offered a choice, the text now says what was chosen and marks it "(ruling n)", and section 11 records the ten decisions. Nothing else of the proposal was changed, its figures and appendices included. The plan that builds it, `docs/superpowers/plans/2026-10-15-gearscape-wilderness-risk.md`, fits it to the code as it stands on 2026-10-15 (bank mode shows only what was found, Getting there, hidden accounts, the simplified panel); where the plan decides more than this document says, its section 3 names the decision.

**After it was built.** Appendix F records what the review of the built work changed (2026-10-15); where it differs from sections 5 to 7, it wins.

**Scope (rulings).** The ten Wilderness bosses of the catalogue, the King Black Dragon in a zone of its own, and Slayer tasks from Krystilia. Built after stage 3a, because it changes the same selection code.

**Where the evidence lies.** Everything this document rests on lies outside the repository, in `E:\Koding\gearscape-saved-2a\wilderness`: `wiki/` (the wiki answers of 2026-10-13), `scripts/` (the throwaway scripts, which import the repository's own modules) and `out/` (their output). Every path below written as `wiki/…`, `scripts/…`, `out/…` or `parts/…` is relative to that folder.

## 0. Summary

**The user's request.** "I really like how it works with my bank, but Wilderness bosses should be handled, since it can get expensive to risk as much gear as you picked. It should be as cheap as possible and only 3 items, because if you die you still keep the 3 best items."

**What is recommended.** For a Wilderness activity, bank mode keeps the weapon, keeps at most K − 1 further picks that are worth protecting (K is 3 by default), and fills every other slot with the wiki's best-ranked found item that costs at most a limit to lose (25,000 gp by default; the user can choose 10,000, 50,000 or 100,000 gp instead, ruling 1). The picks worth protecting are chosen by how much of the setup's damage bonus they add over the item that would otherwise fill the slot, not by "the weapon first" and not by price. An item that the wiki says would be lost for good is never worn. A slot for which the bank holds nothing under the limit stays empty and names the cheap items the wiki lists for it. The setup then states what a kill by another player would cost, in gp, with what the figure leaves out. Every Wilderness setup has a switch "Wilderness risk mode", on by default and remembered per activity, which shows the setup GearScape picks anywhere else, with its own figure (ruling 4).

**What the simulation shows** (saved wiki data, synthetic banks, 3 items kept, limit 25,000 gp; section 5 and Appendix B):

- Mid bank, Vet'ion and Calvar'ion "Melee": today's picks put 568,000 gp at risk and a Fighter torso that the wiki says is lost for good above level 20 Wilderness. The recommended rule keeps the Abyssal whip, the Dragon defender and the Barrows gloves and puts 22,800 gp at risk.
- Mid bank, Callisto "Magic": 1.65M gp at risk today, 60,800 gp with the rule.
- Late bank, every boss: 62.6M to 243.2M gp at risk today, 0 to 9,500 gp with the rule, at the price of five to seven empty slots, because that bank holds no cheap gear at all.
- The sketch read literally (section 5.3, rule S) prints 47,500 gp for the mid bank at Vet'ion where 568,000 gp and the Fighter torso are at risk, wears a Fighter torso in a Magic setup at Callisto, and leaves six slots empty at Artio and the Chaos Fanatic because the weapon it protects first is worth less than everything else.

**What the wiki says that the sketch did not know** (section 2):

- A death to the boss itself is not what costs the gear. The wiki says a death in the Wilderness without recent player damage is a normal PvM death, and since 27 May 2026 "recent" is 30 seconds: the items go to a gravestone. The figure the app shows is therefore the cost of a kill by another player, and has to say so.
- The game does not rank by Grand Exchange price alone. Items that cannot be traded have a value of their own and take kept places.
- What an untradeable item costs when it is not kept is not zero. The wiki gives a repair cost for 59 breakable items, and says that 18 of them are lost for good above level 20 Wilderness unless they are locked with a Trouver parchment. All ten Wilderness bosses of the catalogue are above level 20.
- The King Black Dragon is not fought in the Wilderness. Its lair is reached through level 42 Wilderness.

## 1. Scope and terms

In scope: the eleven Wilderness activities of the boss catalogue (section 3), the selection rule of bank mode for them, the statement of risk, the reason catalogue entries, the data model, the tests. Slayer tasks assigned by Krystilia use the same rule from stage 3a on (section 3.3).

Out of scope: any DPS figure (§2 of the amendment keeps DPS for stage 2b), planning the inventory (the amendment never rearranges a wiki inventory), anything about playing against other players.

Terms used below:

| Term | Meaning |
| --- | --- |
| player kill | A death the game treats as caused by another player (the wiki's "PvP death"). |
| K | The number of items the game keeps on death: 3, 4, 1 or 0 (section 2.2, rules K1 to K3). |
| kept | Among the K items the game would keep. |
| loss | What a player kill costs for one item that is not kept, in gp (section 5.2). |
| keep value | What the game compares one item by when it chooses the K kept items (section 5.2). |
| limit | The most an item may cost to lose when it is not kept. A setting: 10,000, 25,000 (the default), 50,000 or 100,000 gp (ruling 1). |
| keeper | A pick that is over the limit and is worn because it will be one of the K kept items. |
| Wilderness zone | `in` for a boss fought inside the Wilderness, `approach` for a boss fought outside it and reached only through it. |

## 2. Game rules

### 2.1 How they were verified

Eight requests were sent to `oldschool.runescape.wiki/api.php` on 2026-10-13 with the User-Agent `GearScape/2.0 (OSRS account helper; dev)`: four requests for the wikitext of 83 pages in all, and four for the `infobox_item` bucket with the fields `value` and `high_alchemy_value` (section 7.3). Nothing was crawled. The answers are in `wiki/`, one text file per page with its revision id in the first line.

The wiki's sentences are not copied into this document. Every rule below names its evidence by an id such as K1; Appendix D lists for each id the page, the revision and the line of the saved wikitext where the sentence stands, and `node scripts/evidence.mjs --print` prints all 102 sentences in full. The rules are stated here in this document's own words, as closely as the sentences allow.

The rules changed recently. The page "Items Kept on Death" records a rework of 17 June 2026 (many untradeable items became kept on death in the Wilderness; the broken and mangled states were introduced) and the page "Wilderness" records the change of 27 May 2026 about the 30 seconds. Anything remembered from before those dates must not be used.

### 2.2 Rules the app may state

Each of these is plain enough on the wiki to be said in the app, with the wiki named as the source.

| Id | Rule | Evidence |
| --- | --- | --- |
| R-KEEP-3 | A player who is not skulled keeps the three most valuable items carried when they die. | K1, K3 |
| R-KEEP-4 | The Protect Item prayer, active at the moment of death, keeps one more item: four in all when not skulled. | K2, K3 |
| R-KEEP-SKULL | A skulled player keeps no item, or the single most valuable one with Protect Item. | K3, S1 |
| R-KEEP-HIGHRISK | Protect Item cannot be used on High Risk worlds. | P1, P2 |
| R-SKULL-HOW | A player is skulled by attacking another player unprovoked in the Wilderness, by entering the Abyss without an abyssal bracelet, or by wearing an amulet of avarice. The setting "PK Skull Prevention" stops attacks that would skull. The wiki recommends turning it on when relying on the three kept items. | S2, S3, S4, S5 |
| R-VALUE | "Most valuable" is decided by the effective Grand Exchange value, and by the alchemy value where an item has none. The in-game interface "Items Kept on Death" in the Worn Equipment tab works with Grand Exchange guide prices. | K1, K4, K7, K8 |
| R-PLAYER-KILL | When another player kills you in the Wilderness, every item that is not kept drops for the killer. | D1, D10, D11 |
| R-PVM-DEATH | A death in the Wilderness counts as a PvM death when no player fought you in the 30 seconds before. What is not kept then goes to a gravestone where you died. Food and potions do not go to a gravestone in the Wilderness; they are deleted. | D2, D3, D4, D5, D6 |
| R-BROKEN | 41 breakable untradeable items stay with the player in broken form when a player kills them, at any Wilderness level, and cost a stated amount to repair (Fire cape 150,000, Dragon defender 240,000, Ava's assembler 240,000, Avernic defender 600,000, imbued god capes 96,000). | U1, U5, I1, I4, I5, I6 |
| R-GONE | 18 breakable items do not break above level 20 Wilderness: they are lost for good there when a player kills you and they are not kept, unless they are locked with a Trouver parchment (Infernal cape, Fighter torso, the eight Void Knight pieces, the four coloured Ancient sceptres, Dizana's quiver and their max-cape forms). | U1, I2, I3, I33, G3, G6 |
| R-LOCKED | A locked item (name ending in "(l)") is never lost: it is broken up to level 20 and mangled above level 20, and a mangled item costs 500,000 coins to repair. | U2, U3, U12 |
| R-ETHER | Revenant ether stored in a Wilderness weapon is always lost on a death in the Wilderness, also when the weapon itself is kept. | I20, I21 |
| R-LOOTING-BAG | A looting bag is always lost when a player kills you, and the killer gets what is in it. | I23 |
| R-RUNE-POUCH | A rune pouch or divine rune pouch is lost when a player kills you unless it is locked, and the runes in it are lost either way. | I25, I26, U12 |
| R-ZONE | The whole Wilderness is a PvP area except Ferox Enclave, the Mage Arena bank, the Corporeal Beast's lair and the King Black Dragon's lair. | L1, L5, L6, L7 |
| R-LEVELS | Callisto, Venenatis and Vet'ion: level 35 to 40. Artio, Spindel and Calvar'ion: level 21 to 29. Crazy Archaeologist: 23. Chaos Fanatic: 42. Chaos Elemental: 50 and deeper. Scorpia: 53 to 55. The lever to the King Black Dragon: 42. | L2, L3, L4, L6 |

### 2.3 Rules for single items

These are stated on the page of the item itself and go into the curated table of section 7.2. The app states them only for the item they are about.

| Item | What the wiki says happens on a player kill when it is not kept | Evidence |
| --- | --- | --- |
| Slayer helmet, Slayer helmet (i) | It becomes a black mask that drops for the killer; the imbue cost is refunded; the other parts are lost. | U6, I11 |
| Black mask (i), Berserker ring (i), Ring of suffering (i) | The imbue is lost and refunded. | I12, I13, I14 |
| Magic shortbow (i) | A plain magic shortbow drops for the killer. The scroll cannot be got back. | I15 |
| Ring of wealth (i) | The imbue is lost on any death, kept or not. | I16, U10 |
| Barrows gloves | They turn into coins for the killer. A new pair costs 130,000 coins. | U9, I7, I8 |
| Rune gloves | They turn into coins. A new pair costs 6,500 coins. | I9 |
| Ring of shadows | It turns into coins and its charges are lost. A new one costs 75,000 coins. | I10 |
| Crystal armour and weapons | The killer receives the seed. | I18 |
| Salve amulet(ei) | It is always kept. | I17 |
| Toxic blowpipe | Kept: it keeps its scales and darts. Not kept: they drop with it. | I19 |
| Dragonfire shield, Dragonfire ward, Ancient wyvern shield | They lose their charges when not kept. | U10, I31 |
| Barrows equipment | It drops for the killer in its broken form, and the game compares it by the value of the broken form. | U7, K9 |
| Bracelet of ethereum | It is always lost, with its ether. | I22 |
| God books, god capes, Ava's accumulator, diary rewards and the other items of Perdu's list | When lost they can be got back from their source or bought from Perdu at the listed price (god book 12,000, god cape 23,000, Ava's accumulator 7,000, diary items 200). | I27, I28, I29, I30 |

### 2.4 Whether the rules differ by level and by killer

- **By Wilderness level.** The only line is level 20 (R-GONE, R-LOCKED). On a PvP world the death rules follow the real Wilderness level (D12). All ten bosses fought in the Wilderness are above level 20 (R-LEVELS), so for them the stricter half of every rule applies.
- **By killer.** A player kill and a PvM death are two different deaths (R-PLAYER-KILL, R-PVM-DEATH). The exception is the Revenant Caves, where a death to a revenant counts as a player kill (D8); no boss of the catalogue is fought there, but Krystilia assigns revenants.
- **Inventory.** The K kept items are chosen among everything carried, worn or not (K1). A special-attack weapon or a switch in the inventory therefore competes with the worn picks.
- **Fees.** The six boss lairs share an entry fee of up to 50,000 coins, which is lost to the killer when a player kills you before you have left the Wilderness (L9). The app does not state the fee (ruling 8).

### 2.5 What the wiki does not state clearly enough to print

1. **Stacks.** No page read says whether each arrow or rune of a stack counts as one item among the K kept. The page on 3-iteming only advises keeping ammunition and stackable items to a minimum (S4), and the page "Stackable items" is silent about death.
2. **"Effective" Grand Exchange value.** The word is not defined. For a charged, imbued or otherwise untradeable form of a tradeable item the pages suggest, without saying it, that the tradeable form's price is meant: the Toxic blowpipe page speaks of one high-value item slot (I19), and the wiki's own "Low-Risk" loadout for Calvar'ion wears a Berserker ring (i), which is only low risk if the ring ranks by the plain ring's price.
3. **The value of untradeable items.** The page "Value" says nearly all of them use their own value, and gives Barrows gloves as an exception with 74,400 (K6). The Avernic defender's page says the game compares it at 600,000 (K10), while the item's value in the bucket is 2,500,000. The Barrows gloves page says they turn into 78,000 coins (I8). The three figures do not agree with one rule.
4. **Which untradeable items are kept.** One sentence says an untradeable item that has no use in combat is kept above level 20 (U11); the page calls that list of rules loose. Which items have combat use is not listed anywhere. A second sentence sends other untradeable items to the grave (D9).
5. **Guide price against live price.** The game uses Grand Exchange guide prices (K7). The app holds the live prices of the wiki's price API. The two differ by an amount no page gives.
6. **What a kept item keeps.** Only three cases are stated: the blowpipe keeps its charges, revenant ether is lost anyway, the ring of wealth (i) loses its imbue anyway.
7. **Salve amulets.** The page of the Salve amulet(ei) says it is always kept on a player kill in the Wilderness (I17); the strategy page of Vet'ion says Salve amulets are kept below level 20.
8. **Smite and running out of Prayer.** The strategy pages warn that Protect Item can be lost to Smite. The page of the prayer itself says only that it must be active and where it does not work.

What the app does about each of these is in section 10.

## 3. Which activities are Wilderness activities

### 3.1 Decision

Of the 71 bosses of `boss-keys.json`, ten are fought in the Wilderness and one is fought outside it and reached only through it. The other sixty are not Wilderness activities. Appendix A has all 71 rows with their evidence.

| Boss | Zone | Wilderness level (wiki) | Evidence in the saved data |
| --- | --- | --- | --- |
| Artio | in | 21 to 29 | Section "Wilderness bosses" of the page Boss; strategy page in the category Wilderness; Krystilia assigns its monster rows; "Wilderness" 10 times on its strategy page |
| Callisto | in | 35 to 40 | The same three signals; 14 mentions |
| Calvar'ion | in | 21 to 29 | The same three signals; 15 mentions; its own page says level 21 |
| Chaos Elemental | in | 50 and deeper | The same three signals; 17 mentions |
| Chaos Fanatic | in | 42 | The same three signals; 11 mentions |
| Crazy Archaeologist | in | 23 | The same three signals; 5 mentions |
| Scorpia | in | 53 to 55 | The same three signals; 5 mentions |
| Spindel | in | 21 to 29 | The same three signals; 10 mentions |
| Venenatis | in | 35 to 40 | The same three signals; 23 mentions |
| Vet'ion | in | 35 to 40 | The same three signals; 15 mentions |
| King Black Dragon | approach | the lever stands in level 42 | In the section and in the category, but Krystilia does not assign its rows. The page Boss, the page Wilderness and the lair's own page all say the lair is not in the Wilderness (B1, L5, L6). |

Special cases:

- **King Black Dragon.** Risk exists on the way, not in the fight. A Wilderness weapon gives nothing in the lair. A death in the lair sends the items to a gravestone outside the lever (G13), which stands in the Wilderness. Its strategy page is written for the trip: the first table has the style "4-item melee", and two tabs ("Melee Gravestone method", "Gravestone method") describe carrying better gear in through a gravestone; the variant rules already mark both `special` through the word "smuggle" in their style.
- **Corporeal Beast.** Not a Wilderness activity. The cave entrance is in level 19 to 20 Wilderness, but the cave is outside it and a games necklace teleports into it (L7, G14).
- **Abyssal Sire.** Not a Wilderness activity. One of two ways in (the Abyss) passes the Wilderness and skulls; the fairy ring does not.
- **The pairs.** Artio and Callisto, Spindel and Venenatis, Calvar'ion and Vet'ion are six separate rows of the catalogue, all six inside the Wilderness. There is no sibling outside it. The weaker three are in singles-plus lairs (L8), the stronger three in multi-combat lairs; the selection rule does not differ between them.
- **Revenant maledictus** stands in the section "Wilderness bosses" and is not in the catalogue.

### 3.2 How the app derives it

A curated column in `boss-keys.json`, validated against the saved pages. A rule over monster data alone is not enough: three signals exist and none is right on its own.

| Signal | Rows it marks | Why it cannot decide alone |
| --- | --- | --- |
| The row stands in the section "List of bosses > World bosses > Wilderness bosses" of the page Boss (`parseBossPage` already returns `section`) | 11 | Includes the King Black Dragon, which the section's own first sentence excepts. |
| The strategy page carries `[[Category:Wilderness]]` | 11 | The same eleven. The category also stands on five pages that are no boss (Abyss, Green dragon, Lava dragon, Krystilia, Revenants). |
| A monster row of the boss has Krystilia in `assigned_by` | 10 | Right today, but it is a fact about Slayer, and it is silent about the King Black Dragon. |
| A weapon of condition-table row 8 stands in a weapon list | 19 | Nine of them are bosses nowhere near the Wilderness whose tables list an Ursine chainmace or a Webweaver bow among others. |

The column is `wilderness: null | { zone, minLevel, maxLevel, source }` (section 7.1; `lairFee` left it with ruling 8). `checkTable` of `scripts/data/build-boss-keys.mjs` gains three checks, each a line of its problem list:

1. A row has a `wilderness` value if and only if one of its `bossPageNames` stands in a row of the section "Wilderness bosses".
2. A row with a `wilderness` value has a strategy page in the category Wilderness.
3. A row has `zone: 'in'` if and only if Krystilia assigns one of its monster rows; a row with `zone: 'approach'` has none.

A new boss that the wiki adds to the section then fails check 1 until a person has read its page and typed the row.

### 3.3 Slayer tasks from Krystilia

From stage 3a on, a Slayer activity is a Wilderness activity with `zone: 'in'` when `slayer.master` is Krystilia (§11.6). The wiki says only kills inside the Wilderness count for her tasks (L10). Three points follow:

- The master comes from the exporter only. With the RuneLite config as the source the master is not known, but the config stores the task's location. The project lead's ruling on Q1 of the plan (2026-10-15): the Wilderness rules apply exactly when the task's master is Krystilia or its location names the Wilderness; otherwise not. No switch "I am doing this task in the Wilderness" is built. One pattern reads the word Wilderness for the task and for Getting there's places (`namesWilderness()` of `slayer/taskName.js`), and `WILDERNESS_TASK` of a task whose master is not named says where it is, not who gave it (Appendix F.13).
- The level is not known: Krystilia's tasks range from level 17 (Wilderness Slayer Cave, L11) to the deep Wilderness. The app applies the rules of above level 20 to every such task, because that is the half that can only err towards wearing less. Her page has a column "Wilderness Level" per task, which can be read later if the difference is wanted.
- A boss task from Krystilia opens the boss's own activity (§11.4), which already has its zone.

The generic variant "Ranged (Wilderness Slayer)" stays the default for her tasks as §11.3 says; the risk rule then runs on it like on any table.

### 3.4 What a zone switches on

| | `in` | `approach` | Krystilia task |
| --- | --- | --- | --- |
| `call.wilderness` (the location condition of §7.4, Wilderness weapons count) | true | false | true |
| The switch "Wilderness risk mode" in bank mode (ruling 4) | drawn, on by default | drawn, on by default | drawn, on by default |
| The risk rule of section 5 in bank mode | on while the switch is | on while the switch is | on while the switch is |
| The note about the place | `WILDERNESS_BOSS`, form `in` | `WILDERNESS_BOSS`, form `approach` | `WILDERNESS_TASK` (exists) |
| The note about a death to the monster | `RISK_PVM_DEATH`, form `in` | `RISK_PVM_DEATH`, form `approach` | none (the Revenant Caves break the rule) |

When this was proposed, `engines.js` passed `wilderness: false` in every call; since stage 3a it passes true for an activity the account's Krystilia task counts for. For a boss the zone test of the first row takes the place of that line.

## 4. What the wiki's Wilderness pages recommend

Read: the saved strategy pages of the eleven bosses, and `Krystilia/Strategies`, `Revenants/Strategies` and `Slayer training`.

**Counts.**

- The eleven bosses have 20 gear tables, 6 example loadouts shown as variants, and 23 inventories attached to variants plus 1 loose one.
- No gear table has a budget, cheap or low-risk tab. The 20 tab labels are "Ranged" (6), "Melee" (6), "Magic" (4), "Twisted Bow / Bowfa", "Crossbow & shield", "Melee Gravestone method" and "Gravestone method" (both King Black Dragon, both `special`).
- One table has a risk word in its style: "4-item melee" (King Black Dragon, tab "Melee").
- Three of the six example loadouts are labelled by risk: Calvar'ion has "Recommended", "Low-Risk" and "High-risk". The other three are "Example melee setup" and "Example ranged setup" (Venenatis) and "Dragon Hunter Wand" (King Black Dragon).
- Across all 477 gear tables of the saved data, four tabs are labelled by risk ("Low Risk" and "Low Risk Melee" on `Aviansie/Strategies`, "Staff of the dead (high-risk)" and "Dinh's bulwark (low-risk)" on `Hunter training`) and three by budget ("Budget" at the Fortis Colosseum, "Budget gear" for chompy hunting, "Melee (Budget)" at the Giant Mole). None belongs to a Wilderness boss.
- Sentences that speak of risk, protection, kept items, 3 or 4 items, cheap gear, skulls or Trouver parchments (a word list, so the counts are approximate): Calvar'ion 31, Vet'ion 20, Venenatis 18, Chaos Elemental 17, Artio 16, King Black Dragon 14, Spindel 8, Callisto 5, Scorpia 3, Chaos Fanatic 2, Crazy Archaeologist 0.

**What the pages say.** They do not offer a budget table. They write one table per style, ordered from the item to protect down to the cheap alternative, and explain in prose how to use it:

- Bring three or four strong items and cheap gear otherwise (G7, G9, G10, G11, G15). Venenatis names the four: the chainmace, the strongest defender, the amulet and the best strength ring.
- Some rows are written to be the kept items (G5), and the table rows carry footnotes that say so: crystal armour is kept ahead of other valuable items (G2); an item is lost above level 20 unless it is locked (G6); a cape has a repair fee when it is not kept; a mace should hold little ether, because the ether is lost (G8).
- A low-risk setup is a Helm of Neitiznot, a mythical cape and dragonhide or Proselyte (G4). In the "Recommended" and "Low-Risk" loadouts of Calvar'ion and in the Vet'ion and Venenatis examples, the cheap pieces are a Helm of Neitiznot (44,800 gp at the saved prices), Black d'hide body and chaps (7,400 and 2,700), Mixed hide boots and cape (16,700 and 20,200), Barrows gloves, a Salve amulet and Rada's blessing. Nothing cheap in them costs more than the Helm of Neitiznot.
- Check "Items Kept on Death" in the game, with "Wilderness beyond level 20" switched on, before going (G1 and the Calvar'ion and Vet'ion pages).

The footnotes are `notes` of their `GearAlt` and already reach the user as `NOTE_WIKI` on a picked item and in Recommended mode. Nothing has to be built for them.

**Priced against the banks** (`out/c-loadouts.txt`): the "Recommended" loadout of Calvar'ion keeps the Ultor ring, the Ursine chainmace and the Avernic defender and puts about 202,000 gp at risk, and an Infernal cape that is gone for good unless locked. The mid bank holds 5 of its 11 items, the late bank 5.

**Should the default variant prefer such a tab?** No.

- There is no such tab among the gear tables of a Wilderness boss, so a label rule would match nothing today.
- The low-risk material is in example loadouts, which have no ranks and are never the default (§8.2). They stay in the strip as wiki examples.
- The order of §8.2 stays as it is, computed on the risk-aware picks: demotions, a found listed weapon, coverage, ties. The weapon is the same in both modes, so the rule "a found listed weapon first" decides as before; only the coverage changes. In the simulation (`out/f-default.txt`) 2 of the 22 pairs of boss and bank then open on another table: Callisto with the mid bank opens on "Ranged" (coverage 0.554) instead of "Magic" (0.478 with the rule, 0.653 today), and Artio with the late bank on "Ranged" (0.427) instead of "Magic" (0.373). Both changes go to the table of which the rule leaves more standing. The tables of Appendix B show the table that is the default today.
- The two King Black Dragon tabs about the gravestone stay `special`.

## 5. The selection rule

### 5.1 How it was simulated

`scripts/sim-lib.mjs` builds the app's own context from the saved data of stage 2a (`scripts/data/saved.mjs`, `seed-cache.mjs`, the curated tables, the synthetic banks) and calls the repository's `selectSlots`. The candidates of a slot are read from the real walk: the pick is marked "I can't use this" and the walk runs again, which gives the next item, down to an empty slot. So every candidate has passed the conditions, the label hint and the ammunition rules of §8.3, and the fills come in the order of `FILL_STAT`. Prices are the saved live prices of 2026-10-12. The values of untradeable items are those of the wiki's item bucket of 2026-10-13. `scripts/rules.mjs` holds the rules compared; `scripts/d-sim.mjs` prints the tables.

The simulation covers the worn slots and the special-attack weapons that bank mode lists under "Carry". The ammunition slot is left out of every figure, whatever it holds; under the rule of section 5.6 a blessing worn there is counted, which adds the 3,200 gp of a Holy blessing to the mid bank's melee and magic rows. The wiki inventory of each variant is priced on a line below each table.

### 5.2 What an item is worth: two numbers

The sketch uses one number, the Grand Exchange value. Two are needed, and they differ for every untradeable item.

**Loss**: what a player kill costs for an item that is not kept. First match:

| # | Item | Loss | Basis shown |
| --- | --- | --- | --- |
| 1 | It has a live price | The mid price (base §7) | `price` |
| 2 | It has none, but a tradeable version of its item page has one (a charged weapon, a degraded Barrows piece) | The lowest such price; this is the rule `tradeOf` of `recommended.js` already uses | `price` |
| 3 | The curated table says it is kept | 0 | `kept` |
| 4 | The table says it breaks | Its repair cost (plus the price of the item the table names in `plusPriceOf`), locked or not | `repair` |
| 5 | The table says it is lost above level 20, or the item is on the table's list `lockedMangled` (the Ancient sceptre, I32), and the held copy is locked | 500,000 | `mangled` |
| 6 | The table says it is lost above level 20, and the held copy is not locked | None: the item is gone for good | `gone` |
| 7 | The table says it turns into named tradeable items | The sum of their prices, and of the price of the item the table names in `plusPriceOf` (the Magic shortbow scroll, which cannot be got back, I15); not known where one of them has no price | `converted` |
| 8 | The table says it turns into coins and is bought again | The price of a new one | `rebuy` |
| 9 | It is on Perdu's list | Perdu's price, as an upper bound | `perdu` |
| 10 | Anything else | Not known | `unknown` |

A copy is locked when its version on its item page begins "Locked" or its name holds "(l)". A locked copy changes the loss only of an item that is lost above level 20 and of an item of `lockedMangled`: the page "(l)" says that a locked item it does not list behaves like its unlocked form (`wiki/_l_.wiki.txt:12`, its example the Fire cape (l)), so a Fire cape (l) costs 150,000 and an Avernic defender (l) 600,000 to repair (the plan's D7). Every rule of the table answers for the alias family of a name (section 7.2, the plan's D25): a Fighter torso (or) is gone and a Fighter torso (l)(or) mangled, a Dragon defender (t) costs the Dragon defender's 240,000, a recoloured Slayer helmet (i) turns into a Black mask.

**Keep value**: what the game compares the item by.

| # | Item | Keep value |
| --- | --- | --- |
| 1 | Loss basis `price` | The same price. For a Barrows piece: the price of its broken version (K9). |
| 2 | Loss basis `converted` | The same sum of prices, the price of `plusPriceOf` included. This is an assumption (section 2.5, point 2) and the pick says so when it matters. |
| 3 | The table gives a figure the wiki states (Avernic defender 600,000; Barrows gloves 74,400) | That figure |
| 4 | Any other untradeable item | Its own `value` from the item index (K6) |
| 5 | No value known (an item index without the field) | For an item with a row in the curated table: its loss. Otherwise not known. |

**Limit value**: the loss, and where the loss is not known, the keep value. It is the number held against the limit.

The values the wiki gives untradeable gear are clearly chosen as an order of protection (Fire cape 65,007, Fighter torso 65,006, Dragon defender 68,007, Rune defender 65,004), which supports rule 4.

### 5.3 The rules compared

| | Rule | Which picks are kept | The other slots |
| --- | --- | --- | --- |
| S | The sketch, read literally | The weapon first, then the K − 1 slots where the wiki rank drops most between the best found item and the cheapest | The cheapest wiki-listed found item by Grand Exchange value (an untradeable item counts 0), a cheap fill where no listed item is found; a pick worth more than a protected one is replaced |
| B | A gp budget for the whole setup (100,000 gp) | The K most valuable normal picks | Start from the normal picks and replace the dearest unprotected item by its next cheaper candidate until the sum is under the budget; a slot may end empty |
| C | Keep the most valuable, cap the rest (25,000 gp per item) | The weapon when it is over the cap, then the dearest other picks | The first candidate in wiki order, then fill order, that costs at most the cap; else empty |
| W | The wiki's budget tab and nothing more | — | — |
| R | Recommended (limit 25,000 gp per item) | The weapon when it is over the limit, then the picks that add the most of the setup's damage bonus over the slot's cheap choice | As C |

B, C and R use the two numbers of section 5.2; S uses the Grand Exchange value, as the sketch says. For every rule the kept items are then worked out as the game does it: the K items with the highest keep value among everything worn and carried.

W cannot be evaluated: section 4 found no such tab for any Wilderness boss.

A sixth candidate, R with "the cheapest candidate under the limit" in place of "the best-ranked candidate under the limit", was looked at on the candidate lists and not run as a rule of its own: on the mid bank it differs from R in three slots, and each difference is the silliness the brief warns of (section 5.5).

### 5.4 Results

At risk in gp, 3 items kept, default variant of each boss. "Sketch says" is the figure point 4 of the sketch would print for S's own picks. Full tables: Appendix B. Other settings: Appendix C.

| Boss, bank, variant | Today | S | Sketch says | B 100k | C 25k | R 25k | Empty slots under R |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 23.4k | 0 | 0 | 23.4k | 23.4k | 23.4k | 0 (S: 6) |
| Callisto, mid, Magic | 1.65M | 488k and a Fighter torso gone | 323k | 68.3k | 68.3k | 60.8k | 0 |
| Calvar'ion, mid, Melee | 568k and a Fighter torso gone | the same | 47.5k | 79.1k | 39.8k | 22.8k | 0 |
| Chaos Elemental, mid, Melee | 592k | 592k | 71.6k | 96.4k | 57.1k | 50.1k | 0 |
| Chaos Fanatic, mid, Ranged | 28.2k | 0 | 0 | 28.2k | 28.2k | 28.2k | 0 (S: 6) |
| Crazy Archaeologist, mid, Magic | 861k | 179k | 13.5k | 68.3k | 68.3k | 60.8k | 0 |
| King Black Dragon, mid, Crossbow & shield | 71.6k | 26.8k | 10.4k | 71.6k | 32.3k | 37.0k | 0 (S: 1) |
| Scorpia, mid, Magic | 839k | 157k | 14.3k | 85.4k | 46.1k | 38.6k | 0 |
| Spindel, mid, Ranged | 48.8k | 38.7k | 10.3k | 48.8k | 48.8k | 48.8k | 0 (S: 1) |
| Venenatis, mid, Ranged | 38.9k | 29.5k | 2.9k | 38.9k | 38.9k | 38.9k | 0 (S: 1) |
| Vet'ion, mid, Melee | 568k and a Fighter torso gone | the same | 47.5k | 79.1k | 39.8k | 22.8k | 0 |
| Artio, late, Magic | 86.6M | 4.91M | 4.81M | 96.0k | 0 | 0 | 6 |
| Callisto, late, Ranged | 74.6M | 41.5M | 41.3M | 96.0k | 0 | 0 | 6 |
| Calvar'ion, late, Melee | 243.2M and an Infernal cape gone | 170.3M and the cape | 170.3M | 96.0k | 0 | 0 | 5 |
| Chaos Elemental, late, Ranged | 150.1M | 56.3M | 36.8M | 96.0k | 0 | 0 | 6 |
| Chaos Fanatic, late, Ranged | 174.0M | 41.5M | 41.3M | 96.0k | 0 | 0 | 6 |
| Crazy Archaeologist, late, Magic | 62.6M | 4.91M | 376k | 17.6M | 9.5k | 9.5k | 6 |
| King Black Dragon, late, Crossbow & shield | 161.8M | 53.2M | 53.0M | 30.6M | 9.5k | 0 | 7 |
| Scorpia, late, Magic | 62.6M | 4.91M | 376k | 17.6M | 9.5k | 9.5k | 6 |
| Spindel, late, Ranged | 74.6M | 41.5M | 41.3M | 96.0k | 0 | 0 | 6 |
| Venenatis, late, Ranged | 174.0M | 41.5M | 41.3M | 96.0k | 0 | 0 | 6 |
| Vet'ion, late, Melee | 243.2M and an Infernal cape gone | 170.3M and the cape | 170.3M | 96.0k | 0 | 0 | 5 |

Three results in full.

**Vet'ion, mid bank, "Melee", 3 kept.** Today: Abyssal whip, Dragon defender, Helm of Neitiznot, Fire cape, Salve amulet(ei), Fighter torso, Black d'hide chaps, Barrows gloves, Dragon boots, Berserker ring, Holy blessing. The game would keep the Berserker ring, the whip and the Dragon boots. A player kill then costs the repair of the defender (240,000) and of the cape (150,000), new Barrows gloves (130,000), the helm and the rest: 568,000 gp, and the Fighter torso for good. Under R: the whip is kept; the Dragon defender is kept (+6 strength bonus over the Unholy book); the Barrows gloves are kept (+6 strength bonus over the Combat bracelet). The other slots: Proselyte sallet, Ardougne cloak 2, Salve amulet(ei), Black d'hide body, Black d'hide chaps, Rune boots, Explorer's ring 2, Holy blessing. At risk: 22,800 gp. The Berserker ring (+4 strength bonus) stays in the bank: with three places, the defender and the gloves add more.

**Callisto, mid bank, "Magic", 3 kept.** Today 1.65M gp is at risk (Ahrim's hood, Occult necklace, Seers ring, Barrows gloves and more). Under R: Trident of the Seas, Occult necklace (+5% magic damage over the Amulet of glory) and Ahrim's robetop (+1% over the Black d'hide body) are kept; the rest is a Proselyte sallet, a Saradomin cape, an Unholy book, Black d'hide chaps, a Combat bracelet, Mystic boots and an Explorer's ring 2. At risk: 60,800 gp, of which 35,000 gp are Perdu's prices for the book and the cape, which their own pages say can be got back for nothing. S replaces the robetop with a Fighter torso, because a Fighter torso has no Grand Exchange value.

**Calvar'ion, late bank, "Melee", 3 kept.** Today 243.2M gp is at risk and an Infernal cape for good. Under R: Scythe of Vitur, Ultor ring (+12 strength bonus) and Torva full helm (+8) are kept, the Salve amulet(ei) and Rada's blessing 4 are worn, and five slots are empty because the bank holds nothing for them under the limit. Each empty slot names what the wiki lists under the limit, in wiki order: for the body, Black d'hide body at 7,400 gp, Mixed hide top at 16,400 gp and Proselyte hauberk at 7,000 gp; for the feet, Rune boots at 6,800 gp, Mixed hide boots at 16,700 gp and Climbing boots at 617 gp; and so on. The Ferocious gloves are passed over: they cannot be traded, the wiki page read says nothing about their death, and the game values them at 100,000 gp, above the limit.

### 5.5 Judgement

**S, the sketch.** It fails in four ways, each seen in the tables.

- *Its figure is not honest.* Grand Exchange value counts a Dragon defender, a Fire cape and Barrows gloves as nothing. For the mid bank at Vet'ion it prints 47,500 gp where 568,000 gp and a Fighter torso are at risk; at the Crazy Archaeologist with the late bank it prints 376,000 gp where 4.91M gp is at risk, because the Elidinis' ward (f), which cannot be traded and which the game values at 5.75M, takes a kept place from the Eternal boots.
- *"Cheapest" picks what is lost for good.* An untradeable item is always the cheapest by Grand Exchange value. S wears a Fighter torso wherever one is a candidate, including in a Magic setup.
- *"The weapon first" empties the setup.* The mid bank's weapon at Artio is a Magic shortbow (i); whatever value it is given, it is worth less than everything else, and enforcing that the protected picks are the most valuable removes six of the other nine picks. The same happens at the Chaos Fanatic, and the neck slot is emptied at Spindel, Venenatis and the King Black Dragon because the amulet found is worth more than a Rune crossbow.
- *"Cheapest found" is not cheap.* The late bank's cheapest head for a Ranged table is a Masori mask (f) at 17.7M. Without a limit and without the choice of leaving a slot empty, S still risks 4.9M to 170M gp with that bank.

**B, a budget.** It reaches its target and keeps more of the wiki's ranks than a cap does. Two faults. The kept items are the most valuable normal picks, so where the weapon is not among them it stays unprotected: with the late bank 17.6M gp (a Sanguinesti staff next to three Ancestral pieces) at the Crazy Archaeologist and Scorpia, and 30.6M gp at the King Black Dragon. Forcing the weapon into the kept set instead reproduces the third fault of S. And the order of replacement ("the dearest unprotected item first, until the sum fits") is true but cannot be read off the slot it is shown on: why the helm was replaced depends on what the cape cost.

**C, keep the most valuable and cap the rest.** Simple and honest; every slot explains itself ("over the limit"). Its weakness is what it keeps. At Vet'ion with the mid bank it keeps the whip, the Berserker ring (+4 strength bonus) and the Dragon boots (+2 over Rune boots) and so has to leave the Dragon defender (+6) and the Barrows gloves (+6) at home: it risks 39,800 gp for a weaker setup than R risks 22,800 gp for. Price is a poor stand-in for what an item adds.

**R, the recommendation.** Among B, C and R it has the lowest figure, or shares it, in 21 of the 22 rows, and is strictly below both in 7. The one exception is the King Black Dragon with the mid bank, where it keeps a Helm of Neitiznot (+3 ranged attack over the Proselyte sallet) and C keeps an Amulet of fury, and R risks 4,700 gp more. S is lower in a few rows only by emptying the setup or by counting untradeable items as nothing. What it keeps is what the wiki's own pages tell a player to keep: a strong weapon, the defender, the best strength ring, the amulet (G7, G9). Checked against the brief:

- *Does the setup still kill the boss sensibly?* With the mid bank, yes: no slot is empty at any of the eleven, and the weapon is never touched. With the late bank the setup is three strong items and little else, which is what that bank allows; the empty slots say what to buy for a few thousand gp each.
- *Is anything silly?* The weapon is always kept when it is worth keeping, and never forces anything else out when it is not. No item is replaced to save a few hundred gp, because the rule takes the best-ranked item under the limit and not the cheapest: at Venenatis "Melee" with the mid bank the cheapest rule would swap a Black d'hide body (7,400 gp, wiki choice 2) for a Proselyte hauberk (7,000 gp, choice 3), Rune boots for Climbing boots, and a Combat bracelet with +6 strength bonus for Black d'hide vambraces, to save 400, 6,200 and 9,700 gp. No uncharged or broken copy is picked for its price: the copy is chosen as §6.3 chooses it, and only then priced.
- *Is the figure honest?* It counts repair costs and replacement costs, never counts an unknown as zero without saying so, and is stated as the cost of a player kill at the app's prices. Section 6 has the sentences.

What R costs: it needs an estimate ("adds the most damage bonus") that the app must label as one, and it needs the item's `value` in the item index.

**The limit.** 25,000 gp is proposed as the default. Appendix C has the mid bank at 10,000, 50,000 and 100,000. At 10,000 gp an Amulet of glory (10,200 gp) and an Unholy book (12,000 gp at Perdu) no longer fit, and the mid bank's figures fall only to 20,000 to 31,000 gp. At 50,000 gp the Helm of Neitiznot stays everywhere and the figures of the melee and magic tables rise to 62,000 to 100,000 gp; 100,000 gp gives the same picks as 50,000 gp. The wiki's own examples would argue for 50,000 gp (section 4: their dearest cheap piece is the Helm of Neitiznot); the user's words argue for the lower value. Ruling 1 chose 25,000 gp as the default and offers 10,000, 50,000 and 100,000 gp beside it.

### 5.6 The recommended rule as numbered steps

The rule replaces steps 2 to 9 of §8.3 for a call that carries a risk profile `{ zone, kept: K, limit: L }` in bank mode with the switch "Wilderness risk mode" on (ruling 4). `L` is one of 10,000, 25,000, 50,000 and 100,000 (ruling 1); there is no setting without a limit. Step 1 of §8.3 (resolve and mark) and step 10 (check) stand.

**Values.** For every held item the two numbers and the limit value of section 5.2. An item is *wearable* unless (a) its loss basis is `gone`, or (b) its loss is not known and its keep value is above `L` or not known. A wearable item is *cheap* when its limit value is at most `L`.

1. **No set is worn.** Every set of the condition table is treated as not worn, complete or not. A piece of a set is passed over with `SKIP_RISK_SET` where the walk reaches it (a list whose first found item is worn never reaches the piece below it). (A set is worn whole or not at all, its pieces would need three or four of the K places, and the Void Knight pieces are among the items lost for good.) A set a row of required items locks stays worn: the row asks for it. No set tab is offered in the Wilderness either, for any call with a risk profile, whether its switch is on or off (the set alternative plan, D19; `setTabsOf()` of `setTabs.js` offers none, and `selectSlots` refuses a forced set there): with the switch off the default walk stays the one of every other place, and may wear a gate set where the coverage rises, as before.
2. **Required items** (stage 3a; the plan's D26). A slot that step 3 of §8.3 locks is locked here too. Its candidates are the found entries of the row, in the order §8.3 places them (those the slot's list names, as it ranks them, then the others in the row's order): `best` is the first, today's pick, and `cheap` the first that is wearable and cheap. In step 5 such a slot takes the next free place right after the weapon, in the order of `WORN_SLOTS`, when `best` is wearable and its limit value is above `L`, and wears `best`. A locked slot that is not a keeper wears the first of its entries that step 7 lets through, with the reasons of those ahead of it; the first cheap one where step 7's order check passes every cheap one over (the row needs it); and where no entry is wearable and cheap, `best` all the same, as the weapon is worn: its loss is in the figure, it is named in `requiredUnkept` with `RISK_WEAPON_UNKEPT` of the form `required`, and a `best` that is lost for good is named in `RISK_GONE_WORN` (section 7.9, invariant 1).
3. **The weapon** is chosen exactly as in steps 4 and 5 of §8.3, with two changes: `call.wilderness` is true only for zone `in` and for a Wilderness task (Krystilia's, or one whose location names the Wilderness), and a candidate that is not wearable is passed over (`SKIP_RISK_GONE` or `SKIP_RISK_UNKNOWN`, after every reason of today; another held copy of the same name may still do), and a fill is chosen among wearable items only. With K at least 1 the weapon is never replaced because of its price. With K = 0 it obeys the limit as every other slot does (Appendix F.11): the best listed weapon found under the limit, else the listed one found that costs least to lose, else a fill among what is cheap. A two-handed weapon leaves the shield empty as today and takes one place, not two.
4. **Candidates.** For each of head, neck, cape, body, legs, hands, feet, ring and shield, the ordered list of everything the walk of §8.3 step 8 would accept if the items before it were absent, from one walk of the slot (the plan's D12): first the found items of the wiki's list in wiki order (first part of each cell, or the part of the weapon's class in a multi-style table), up to a "None" row, then, unless a "None" row came first, the fill candidates in the order of §8.5, limited to those with a positive value in at least one compared bonus (`rankSlot`). Each item once. A slot a row of required items locks has the row's found entries instead (step 2). `best` is the first wearable candidate. `cheap` is the first wearable cheap candidate; a slot may have none.
5. **Keepers.**
   1. The weapon is a keeper when K is at least 1 and its limit value is above `L`. It takes the first place.
   2. A slot is *wanted* when its `best` has a limit value above `L`.
   3. Order the wanted slots by gain, largest first. The gain of a slot is the difference between `best` and `cheap` (an empty slot counts 0) in the first bonus §8.5 compares for the class the open slots are filled for: strength bonus for melee, ranged strength for ranged, magic damage for magic. Ties: the gain in the second bonus (the attack bonus of the picked weapon's best type, ranged attack, magic attack); then the higher loss; then the order of `WORN_SLOTS`.
   4. Take wanted slots in that order while places are free. A slot with no gain in either bonus is taken last, and only while a place is still free: it is then one of the K most valuable items anyway. A slot that is taken wears its `best`. `RISK_KEPT` names the gain in the first bonus where it is above 0, else in the second, and `over` the slot's `cheap` (its wiki name, or the held item's for a fill); a keeper without a gain (the weapon, a required slot, a special weapon, a slot that took a free place) has none.
   5. Then, while places are free, the special-attack weapons of step 10 that are wearable and over `L`, the most valuable first.
6. **The floor** is the lowest keep value among the keepers, the special weapons of 5.5 among them (so that nothing worn unkept can outrank any keeper; section 7.9, invariant 5); infinity when there is none.
7. **The other slots.** For every slot that is not a keeper's, walk the slot's candidates in order. Pass over, with the reason named, behind every reason of today: an item that is not wearable (`SKIP_RISK_GONE`, `SKIP_RISK_UNKNOWN`); an item whose limit value is above `L` (`SKIP_RISK_LIMIT`); an item whose keep value times 1.25 is above the floor (`SKIP_RISK_ORDER`: the game might keep it in a keeper's place). A refused copy is named by its own name, and a copy two names of the list stand for is passed over once; a fill refused before the pick is named among the passed-over items behind those of the list, with one of the three places kept for it. The first candidate left is the pick, with the primary reason it has today (a fill: `FILL_STAT` with `limit`). Nothing left, after an item was passed over for what it costs to lose: the slot is empty with `KEEP_EMPTY`, why `riskLimit`, and the detail `RISK_BUY` naming up to three items of the slot's wiki list before a "None" row, found or not, that are tradeable and cost at most `L`, in wiki order (no detail where there is none). Nothing left otherwise: the slot is empty as today.
8. **Check the order.** Take everything worn (without the ammunition) and carried (step 10) and sort it by keep value (step 11). If a keeper is not among the first K, drop the keeper with the lowest keep value from the keepers (on a tie the one taken last), and run from step 6 again. The loop ends because the keepers only shrink. A weapon that is dropped stays worn and is not kept (step 13); a special weapon that is dropped is left out (step 10). Since unkept picks are held under the floor, the loop drops a keeper only for what step 7 does not hold: the weapon, an item of a required slot worn over the limit, a tie.
9. **Ammunition** a weapon fires is chosen as in §8.3 step 7, held to the limit for a stack of 100 (Appendix F.12): a copy of which 100 cost more than `L`, or that has no price, is passed over with `SKIP_RISK_AMMO`; where every listed one found is passed over, the priced one whose 100 cost least (`RISK_AMMO` with `over`), and where none has a price today's pick with `RISK_AMMO_NO_PRICE`. It is in no figure and no kept set: its cost hangs on how many pieces are brought. The pick carries `RISK_AMMO` with the price of one piece and of 100 where it has a price. A blessing in the slot is an item like any other: it is walked as in step 7 (a fill of it with `FILL_STAT` and `limit`), and it counts among everything worn in steps 8, 11 and 12; the ammunition those steps leave out is ammunition a weapon fires (section 5.1 counts the blessing likewise).
10. **Special-attack weapons.** A found alternative of the `special` list is carried when it is wearable and cheap and its keep value times 1.25 is at most the floor, or when it took a place in 5.5. Every other found special weapon is left out and named in `RISK_SPECIAL_LEFT`, one note per cause (the plan's D19): `gone` or `unknown` for one that is not wearable (lost for good; no rule and no value of `L` or less), `limit` for one over the limit with no place for it, `order` for a cheap one whose keep value times 1.25 is above the floor.
11. **Kept items.** The kept items are the K items with the highest keep value among everything worn (without the ammunition) and carried. Where two have the same keep value, the one that costs less to lose counts as kept, so that the figure is never too low. (The wiki says the game settles a tie by the place in the inventory, which the app does not know.)
12. **The figure** is the sum of the losses of everything worn and carried that is not kept and has a known loss. Items worn with an unknown loss (their keep value is at most `L` by the definition of wearable) are named in `RISK_NOT_COUNTED`.
13. **The weapon when it is not kept.** When step 8 could not keep it, a weapon whose limit value is above `L` is worn all the same, its loss is part of the figure, and the setup carries `RISK_WEAPON_UNKEPT`. With K = 0 the weapon is over `L` only where step 3 finds nothing under it: `RISK_WEAPON_UNKEPT` of the role `cheapest` for the listed weapon that costs least, and, where no listed weapon is found and no fill is cheap, of the role `cheapestFill` for the fill that costs least to lose of those that compete, worn in the place of the strongest (Appendix F.11; the review of the stage 3b part 1 work, finding 1). The items of required slots worn over `L` and not kept (step 2) are named the same way.

Further cases:

- **Ties.** Equal keep values between a keeper and another item cannot occur after step 7 (the factor 1.25). Between two keepers and between two unkept items a tie changes nothing but step 11.
- **Missing prices** (the plan's D28). Without the `prices` dataset, or without the death table, no limit can be applied and no figure worked out, whatever the switch says: the setup is then the normal one, no pick carries what it risks, and the summary has no figure (`total` null) and no kept items; `why` is `noTable` before `noPrices` before `off`. The setup notes `RISK_NO_PRICES` where prices are missing (in the place of `RISK_MODE` with the switch on, after `RISK_MODE_OFF` with it off); a missing death table has no sentence of its own, since the app ships the table (a fault, the line "risk table" of section 7.9). A single item without a price and without a table row has an unknown loss and follows the definition of wearable.
- **Missing values.** An item index fetched before the field `value` was added gives no value for untradeable items. An item with a row in the curated table is then compared by its loss; any other untradeable item is not wearable.
- **Untradeable items.** Covered by the two numbers: a breakable item costs its repair, a locked one 500,000, a listed conversion its price, an item of Perdu's list Perdu's price; an item lost for good is never worn; anything else is worn only when the game itself values it at or under the limit, and is then named as not counted.
- **Items the conditions pass over** (task-only headgear off task, an item marked "I can't use this", a broken copy) are no candidates, as today. Their skip reasons are unchanged and come before any risk reason.
- **Uncharged and degraded copies.** The copy is chosen by §6.3 and carries its warning. A charged item is priced by rule 2 of the loss table.
- **The inventory** is not chosen (§10.1). Section 7.5 says what is added to its annotation.
- **A stand-in under the rule** (the set alternative plan, D7). Where a gear-switch cell of an inventory is not found and the page's tables name a stand-in for it from the bank, the stand-in must also be cheap under `L` while the switch is on; else the next candidate is tried, else the cell stays empty. With the switch off a stand-in is chosen as anywhere. The inventory's figure counts a stand-in by the item it is drawn as, as it counts any drawn item. The dry run's Wilderness check holds it with a reading of its own (`standInOverLimit`).
- **Recommended mode** picks nothing and is unchanged, except for the figures of section 7.4.
- **Default variant.** `summariseVariants` uses the same rule for a call with a risk profile, so the strip, the default variant and the setup agree (section 7.6).
- **Risk mode off** (ruling 4; the plan's D6). With the switch "Wilderness risk mode" off, steps 1 to 10 do not run: the setup is the one of §8.3, with `call.wilderness` as section 3.4 says. Where prices and the death table are there (else see "Missing prices"), steps 11 and 12 still run on its picks, so the setup states its figure, the items the game would keep and what the figure leaves out; an item the wiki says is lost for good is then named in `RISK_GONE_WORN` instead of being counted, and nothing is marked as meant to be kept. Every pick carries its loss line, and a pick the game keeps `RISK_KEPT_FREE`; step 13 does not run.

### 5.7 Constants

| Constant | Value | Why |
| --- | --- | --- |
| Default K | 3 | The user's own statement, and rule R-KEEP-3. |
| Default limit | 25,000 gp | Section 5.5; ruling 1. |
| Limits offered | 10,000, 25,000, 50,000 and 100,000 gp | Ruling 1. |
| Kept settings offered | 3 (default), 4, 1, 0 | Rule R-KEEP-SKULL states all four; ruling 5. |
| Order margin | 1.25 | The game ranks by guide prices the app does not have. An item at risk must be worth at most 80% of the cheapest keeper. A judgement. It did not bind in the mid and late simulations: the cheapest keeper there, a Helm of Neitiznot at 44,800 gp, is worth more than 1.25 times the limit. |
| Items named in `RISK_BUY` | 3 | As many as §8.3 names passed-over items. |

## 6. The sentences

Additions to the reason catalogue of §9. Every sentence is fixed text with parameters; a price or a loss (`gp`, `prices`) is shown through `formatGp` ("about 7.4K gp"), a limit, a game value and a level in full through `formatNumber` ("25,000 gp"), as the plan's D14 says. None says what the user owns, and none states a game rule that section 2 does not carry: a rule is always given as what the wiki says. The forms the plan's review added (its section 10.1) are marked with it below.

### 6.1 Setup-level notes (§9.5)

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `WILDERNESS_BOSS` | zone, minLevel, maxLevel | WIKI | warn | `in`, two levels: "The wiki places this boss in level {minLevel} to {maxLevel} Wilderness, where other players can attack you." `in`, one level: "The wiki places this boss in level {minLevel} Wilderness, where other players can attack you." `in`, no upper level: "The wiki places this boss in level {minLevel} Wilderness or deeper, where other players can attack you." `approach`: "The wiki says this boss's lair is outside the Wilderness and is reached only through level {minLevel} Wilderness, where other players can attack you." |
| `RISK_MODE` | kept, limit, required (optional) | RULE | info | Changed by Appendix F.11 and F.12 (the form for 0, and a sentence about ammunition in every form). kept 3 or 4: "Picked for risk: at most {kept} items of this setup cost more than {limit} gp to lose, and everything else you wear costs {limit} gp or less. The weapon is never swapped for a cheaper one." kept 1: "Picked for risk: at most 1 item of this setup costs more than {limit} gp to lose, and everything else you wear costs {limit} gp or less. The weapon is never swapped for a cheaper one." kept 0: "Picked for risk: everything you wear but the weapon costs {limit} gp or less to lose. The weapon is never swapped for a cheaper one." (The proposal's form without a limit is gone: every setting has one, ruling 1.) With `required` (the plan's review, D26: the items of slots a row of required items locks that are worn over the limit and not kept), the forms for 3, 4 and 1 begin "Picked for risk: apart from {required}, which this setup needs, at most …", and the form for 0 reads "Picked for risk: everything you wear but the weapon and {required}, which this setup needs, costs {limit} gp or less to lose. The weapon is never swapped for a cheaper one." |
| `RISK_MODE_OFF` | — | RULE | info | "Wilderness risk mode is off, so this setup is picked as GearScape picks it anywhere else." Beside the switch while it is off (ruling 4), in the place of `RISK_MODE`. |
| `RISK_GONE_WORN` | items[] | WIKI | warn | "Not in that figure: {items}. The wiki says they are lost for good when a player kills you above level 20 Wilderness and they are not among the items kept, unless they are locked with a Trouver parchment." Only where such an item is worn: with risk mode off (ruling 4), or in a slot a row of required items locks. |
| `RISK_KEPT_RULE` | setting | WIKI | info | 3: "The wiki says a player who is not skulled keeps the 3 most valuable items they carry when they die." 4: "The wiki says a player who is not skulled keeps the 3 most valuable items they carry when they die, and 1 more while the Protect Item prayer is active." 1: "The wiki says a skulled player keeps only the most valuable item they carry, and only while the Protect Item prayer is active." 0: "The wiki says a skulled player keeps nothing when they die without the Protect Item prayer." |
| `RISK_TOTAL` | gp, kept | ESTIMATE | warn | kept above 0: "If another player kills you, about {gp} gp is lost at GearScape's prices: everything you wear and carry here but the {kept} most valuable items." kept 1: "… but the most valuable item." kept 0: "If another player kills you, about {gp} gp is lost at GearScape's prices: everything you wear and carry here." |
| `RISK_EXCLUDES` | — | RULE | info | "Not in that figure: ammunition, runes, charges stored in items, food and potions, and whatever else is in your inventory." |
| `RISK_NOT_COUNTED` | items[] | RULE | info | "Also not in that figure, because GearScape has no price and no wiki rule for them: {items}." |
| `RISK_CHECK_GAME` | — | WIKI | warn | "The game ranks items by its own Grand Exchange guide prices and by its own values for items that cannot be traded. Before you go, open “Items Kept on Death” in the Worn Equipment tab and see what it keeps." |
| `RISK_SKULL` | — | WIKI | warn | "This holds only while you are not skulled. The wiki recommends turning on “PK Skull Prevention” in the game's settings." Emitted with setting 3 or 4. |
| `RISK_PROTECT_ITEM` | — | WIKI | warn | "One of these items is kept only while the Protect Item prayer is active when you die. The wiki says the prayer cannot be used on High Risk worlds." Emitted with setting 4 or 1. |
| `RISK_PVM_DEATH` | zone | WIKI | info | `in`: "If the boss kills you: the wiki says a death counts as a kill by a player only when a player fought you in the 30 seconds before. Otherwise what you do not keep goes to a gravestone where you died, and food and potions are deleted." `approach` (the plan's review, finding 12: G13 speaks of an instance, and G16 warns of the gravestone): "If the boss kills you in an instance: the wiki says the instance collapses and what you do not keep goes to a gravestone outside the lever, which stands in the Wilderness. The wiki also warns that a player killer can use a bug to take the items in your gravestone." |
| `RISK_SPECIAL_LEFT` | items[], cause, limit (optional) | RULE | info | By `cause` (the plan's review, finding 11), one note per cause that has items, in this order. `limit`: "Left in the bank: {items}. In your inventory they would count among your most valuable items, and each costs more than {limit} gp to lose." `order`: "Left in the bank: {items}. In your inventory they would count among your most valuable items, and each is worth nearly as much as an item meant to be kept, so the game might keep it instead." `gone`: "Left in the bank: {items}. GearScape never brings what the wiki says is lost for good when a player kills you above level 20 Wilderness." `unknown`: "Left in the bank: {items}. They cannot be traded, and GearScape has no wiki rule for what a player kill does to them and no value for them of {limit} gp or less." `limit` is needed by the forms `limit` and `unknown`. |
| `RISK_WEAPON_UNKEPT` | item, gp, role (optional), limit (optional) | RULE | warn | The roles `cheapest` of Appendix F.11 and `cheapestFill` besides (with `limit`: "Nothing is kept with this setting, no weapon of the wiki's list for this setup was found in your synced bank, and no weapon found that this setup can use costs {limit} gp or less to lose, so GearScape picks the one that costs least: {item}. About {gp} gp of the figure is the weapon."; its slot's `FILL_STAT` of the basis `leastLoss`: "{Not on the wiki's list for this setup. \| The wiki lists no weapon for this setup.} Of the weapons found in your synced bank that this setup can use, the one that costs least to lose, since none costs {limit} gp or less."). Without `role`, the weapon: "{item} is not among the items kept with this setting. About {gp} gp of the figure is the weapon." `role` `required` (the plan's review, D26), an item of a slot a row of required items locks, with `limit`: "{item} is not among the items kept with this setting. It is worn because this setup needs it, and nothing found for its slot that does the same costs {limit} gp or less to lose. About {gp} gp of the figure is {item}." One note per such item. |
| `RISK_LAIR_FEE` | — | — | — | Not built (ruling 8: no lair entry fee). The proposal's sentence was "The wiki says the entry fee of the boss lairs, up to 50,000 coins, also goes to the killer when a player kills you before you have left the Wilderness." |
| `RISK_NO_PRICES` | — | RULE | warn | "Prices are not downloaded, so this setup could not be picked for risk. It is the setup GearScape picks anywhere else." |

The requested note "risk mode is on and why" is `WILDERNESS_BOSS` (why) followed by `RISK_MODE` (what it does). For a Krystilia task the existing `WILDERNESS_TASK` stands in place of `WILDERNESS_BOSS`.

Order in the panel (§16.6), after the blockers and the variant reason: `WILDERNESS_BOSS` or `WILDERNESS_TASK`, `RISK_MODE` or `RISK_MODE_OFF` (or `RISK_NO_PRICES`), `RISK_KEPT_RULE`, `RISK_TOTAL`, `RISK_EXCLUDES`, `RISK_NOT_COUNTED`, `RISK_GONE_WORN`, `RISK_WEAPON_UNKEPT`, `RISK_SPECIAL_LEFT`, `RISK_CHECK_GAME`, `RISK_SKULL`, `RISK_PROTECT_ITEM`, `RISK_PVM_DEATH`; then the notes of today. Where the panel draws each is the plan's (its D15).

### 6.2 Per-slot details (§9.2)

A slot keeps its one primary reason of §9.1 ("Wiki choice 3 of 5 for this slot."), which stays true. The risk is said in a detail under it.

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `RISK_KEPT` | kept, gain, metric, over | ESTIMATE | info | With a gain and a cheap choice: "Meant to be kept: at GearScape's prices it is one of the {kept} most valuable items of this setup. It gives {gain} more {metric} than {over}, which this slot would hold under your limit." With a gain and no cheap choice: "Meant to be kept: at GearScape's prices it is one of the {kept} most valuable items of this setup. It gives {gain} {metric}, and nothing found for this slot is under your limit." Without a gain (the weapon, a special weapon, a pick that took a free place): "Meant to be kept: at GearScape's prices it is one of the {kept} most valuable items of this setup." Magic damage is written with a percent sign. With kept 1 each form says "it is the most valuable item of this setup" in the place of "it is one of the {kept} most valuable items of this setup", as `RISK_TOTAL` has a form for 1. |
| `RISK_KEPT_FREE` | kept | ESTIMATE | info | "At GearScape's prices this is also one of the {kept} most valuable items of this setup." With kept 1: "At GearScape's prices this is also the most valuable item of this setup." For a cheap pick that step 11 counts as kept because places were free. |
| `RISK_ASSUMED_VALUE` | item, as, gp, plus (optional) | RULE | warn | "GearScape takes the game to rank {item} by the price of {as}, about {gp} gp. The wiki does not say so in plain words. Check it in the game." With `plus` (the plan's review, D27: what is lost with it besides, the Magic shortbow scroll): "GearScape takes the game to rank {item} by the price of {as} and {plus}, about {gp} gp. The wiki does not say so in plain words. Check it in the game." On a keeper whose loss basis is `converted`. |
| `RISK_LOSS` | basis, gp, to, plus (optional) | WIKI | info | `repair`: "If it is not kept: the wiki says it breaks and costs {gp} gp to repair." `mangled`: "If it is not kept: the wiki says a locked item is mangled above level 20 Wilderness and costs {gp} gp to repair." `converted`: "If it is not kept: the wiki says the killer gets {to} for it, about {gp} gp." `converted` with `plus` (the plan's review, D27): "If it is not kept: the wiki says the killer gets {to} for it and the {plus} cannot be got back, about {gp} gp in all." `rebuy`: "If it is not kept: the wiki says it turns into coins for the killer. A new one costs {gp} gp." `perdu`: "If you lose it: the wiki lists it in Perdu's Lost Property shop for {gp} gp." `kept`: "The wiki says this item is always kept when a player kills you in the Wilderness." `gone` (with risk mode off, ruling 4, and in Recommended mode): "If it is not kept: the wiki says it is lost for good above level 20 Wilderness, unless it is locked with a Trouver parchment." On every pick that is not kept, and on a keeper as well, so that the reader sees what the place saves; in Recommended mode on every alternative of a Wilderness table (ruling 9). The proposal's form `price` is `RISK_LOSS_PRICE`. |
| `RISK_LOSS_PRICE` | gp | ESTIMATE | info | The form `price` of `RISK_LOSS` as a code of its own (the plan's review, finding 10: a loss at GearScape's prices is no wiki fact): "If it is not kept: about {gp} gp." |
| `RISK_LOSS_UNKNOWN` | value (optional) | RULE | info | "Not counted: it cannot be traded and GearScape has no wiki rule for it. The game values it at {value} gp." Without a value (a row of Recommended mode, ruling 9; a worn item never lacks one, by the definition of wearable): "Not counted: it cannot be traded, and GearScape has neither a wiki rule nor a value for it." |
| `RISK_BUY` | items[], prices[], limit | ESTIMATE | info | "The wiki's choices for this slot that cost {limit} gp or less: {items}." `items` and `prices` are two lists of one length, and each item is written with its price: "Black d'hide body (about 7.4K gp)". The prices are GearScape's, so the code is ESTIMATE (the plan's review, finding 10). Under an empty slot of why `riskLimit`; left out when there is none. |

The requested reason for a cheap pick, "cheapest of the wiki's choices found in your synced bank, with the passed-over better item and its price", is made of three parts that already have a place: the primary reason of the pick, its loss line under it (`RISK_LOSS`, `RISK_LOSS_PRICE` or `RISK_LOSS_UNKNOWN`, as its basis asks), and one `SKIP_RISK_LIMIT` per better item in the slot's list of passed-over items (at most three, as §16.3 shows them). The word "cheapest" is not used, because the rule does not pick the cheapest (section 5.5).

### 6.3 Skip reasons (§9.3)

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `SKIP_RISK_LIMIT` | item, gp, limit, basis | RULE | info | `price`: "{item}: about {gp} gp, more than your limit of {limit} gp for an item that is not kept." `repair` and `mangled`: "{item}: {gp} gp to repair when it is not kept, more than your limit of {limit} gp." `converted`, `rebuy` and `perdu`: "{item}: about {gp} gp to replace when it is not kept, more than your limit of {limit} gp." |
| `SKIP_RISK_GONE` | item | WIKI | info | "{item}: the wiki says it is lost for good when a player kills you above level 20 Wilderness and it is not among the items kept, unless it is locked with a Trouver parchment. GearScape does not count on it being kept." |
| `SKIP_RISK_UNKNOWN` | item, value | RULE | info | With a value: "{item}: it cannot be traded, GearScape has no wiki rule for what a player kill does to it, and the game values it at {value} gp, more than your limit." Without: "{item}: it cannot be traded, and GearScape has neither a wiki rule nor a value for it." |
| `SKIP_RISK_ORDER` | item, keeper | RULE | info | "{item}: it is worth nearly as much as {keeper}, which is meant to be kept. The game might keep it instead." |
| `SKIP_RISK_SET` | item, set | RULE | info | "{item}: part of the {set} set. GearScape wears no set in a Wilderness setup." |
| `SKIP_RISK_AMMO` | item, stack, limit, gp (optional) | RULE | info | Appendix F.12. With `gp`: "{item}: {stack} of them cost about {gp} gp, more than your limit of {limit} gp." Without: "{item}: GearScape has no price for it, so it cannot tell whether {stack} of them cost {limit} gp or less." |

### 6.4 Changes to existing entries

| Code | Change |
| --- | --- |
| `KEEP_EMPTY` | New value `riskLimit` of `why`, with the parameter `limit`: "Empty: nothing found for this slot in your synced bank may be worn under your limit of {limit} gp." |
| `FILL_STAT`, basis `slotStat` | Optional parameter `limit`. With it the sentence ends "… among the items found in your synced bank that this setup can use and that cost {limit} gp or less to lose ({value})." The definition of "the items this setup can use" in §9.1 gains: in a Wilderness setup, wearable and cheap by section 5.6. |
| `VARIANT_DEFAULT` | No change of text. Its numbers come from the risk-aware picks. |

### 6.5 Warnings on a picked item (§9.4)

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `RISK_ETHER` | weapon | WIKI | warn | "The wiki says the revenant ether in {weapon} is always lost when you die in the Wilderness, also when the weapon is kept." On a picked weapon of condition-table row 8. |
| `RISK_AMMO` | item, gp | RULE | info | "Not in the figure: {item} costs about {gp} gp each, and what you carry of it is at risk." The forms of Appendix F.6 and F.12 besides. |
| `RISK_AMMO_NO_PRICE` | item, stack, limit | RULE | info | Appendix F.12: "Not in the figure: GearScape has no price for {item}, so it could not hold this ammunition to your limit of {limit} gp for {stack}." |

### 6.6 Inventory (§9.6)

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `RISK_INV_ITEM` | item, limit, and one of gp, value, gone (optional) | RULE | warn | By what is known (the plan's review, finding 11); `gp` is a known loss, never a keep value. With `gp`: "{item} costs about {gp} gp to lose, more than your limit of {limit} gp. In your inventory it counts among your most valuable items and can take the place of one that is meant to be kept." With `value`, a loss not known and the game's value above the limit: "{item} cannot be traded, GearScape has no wiki rule for what a player kill does to it, and the game values it at {value} gp, more than your limit of {limit} gp. In your inventory it counts among your most valuable items and can take the place of one that is meant to be kept." With neither: "{item} cannot be traded, and GearScape has neither a wiki rule nor a value for it. In your inventory it may count among your most valuable items and take the place of one that is meant to be kept." With `gone`: "{item}: GearScape never brings what the wiki says is lost for good when a player kills you above level 20 Wilderness. In your inventory it counts among your most valuable items." |
| `RISK_INV_LOOTING_BAG` | — | WIKI | warn | "The wiki says a looting bag is always lost when a player kills you, and the killer gets what is in it." |
| `RISK_INV_RUNE_POUCH` | — | WIKI | warn | "The wiki says a rune pouch is lost when a player kills you unless it is locked with a Trouver parchment, and the runes in it are lost either way." |
| `RISK_INV_TOTAL` | gp | ESTIMATE | info | "As far as its items were found in your synced bank and have a price, this inventory is worth about {gp} gp. That is not part of the figure above." Built (ruling 8), a line of its own beside the worn figure. |

### 6.7 The two settings and the switch

Settings, under a new heading "Wilderness". A help text is a sentence the app shows, so each is the reason `RISK_SETTING_HELP` (RULE, info), with the parameter `setting` choosing its form; the labels and the options are labels of controls.

| Setting | Label | Options | Help text (`RISK_SETTING_HELP`) |
| --- | --- | --- | --- |
| `wildernessKept` | "Items you keep when you die in the Wilderness" | "3 — not skulled" (default); "4 — not skulled, Protect Item active"; "1 — skulled, Protect Item active"; "0 — skulled" (ruling 5) | `kept`: "Used for Wilderness bosses and for Slayer tasks from Krystilia." It is followed by `RISK_KEPT_RULE` of the chosen setting (WIKI), which states the wiki's rule: a RULE sentence states none (the plan's review, finding 10; the proposal's help text went on "The wiki says a player who is not skulled keeps the 3 most valuable items they carry, the Protect Item prayer keeps 1 more, and a skulled player keeps nothing without it."). |
| `wildernessLimit` | "Most an item may cost to lose when it is not kept" | "10,000 gp"; "25,000 gp" (default); "50,000 gp"; "100,000 gp" (ruling 1). There is no "No limit": the switch below shows the setup without the rule. | `limit`: "In a Wilderness setup GearScape wears nothing that costs more than this to lose, unless it is one of the items kept. Lower it to risk less. GearScape always leaves out what the wiki says is lost for good." |

The skulled values are offered because rule R-KEEP-SKULL states them without any doubt (ruling 5).

**The switch "Wilderness risk mode"** (ruling 4) stands on every Wilderness setup in bank mode, on by default. Turned off for an activity, that activity's setup is the one GearScape picks anywhere else (section 5.6, "Risk mode off"), with `RISK_MODE_OFF` beside the switch; the choice is remembered per activity and holds until it is turned on again. Recommended mode picks nothing and has no switch.

## 7. Data model and interface

### 7.1 Boss table

`boss-keys.json`, new column per row:

```
wilderness: null | {
  zone: 'in' | 'approach',
  minLevel: int, maxLevel: int | null,     // as the page Wilderness gives them; null: "and deeper"
  source: url                              // https://oldschool.runescape.wiki/w/Wilderness#Bosses
}
```

Values: section 3.1. `BossEntry` and the boss's `Activity` carry the value as `wilderness`. Validation: section 3.2. (The proposal also held `lairFee`, true for Artio, Callisto, Calvar'ion, Spindel, Venenatis and Vet'ion, for the line `RISK_LAIR_FEE`. Ruling 8 left the line out, and the field with it: nothing would read it.)

### 7.2 A new curated table: `death-items.json`

What the wiki says a player kill does to an item that cannot be traded. Item names are `equipment.json` names or item pages. A name stands for its alias family (the plan's D25): every version of its page, its locked versions among them, every equipment id of the name, and the ids the wiki's alias map sends to any of those (the ornamented, recoloured and locked copies on pages of their own: the Fighter torso (or) and the Fighter torso (l)(or) for the Fighter torso, the Dragon defender (t) for the Dragon defender, the recoloured Slayer helmets (i) for the Slayer helmet (i)). An id a name of the table names directly belongs to that name's entry; an id reached only through a family belongs to the entry whose family reaches it, so the Masori assembler, which the map sends to Ava's assembler, keeps its own row. The alias map is the wiki's own; reading a name as its family does not grow the table by analogy.

```
{ generatedAt,
  rows: [
    { kind: 'broken',  items: [name], repair: int, plusPriceOf: name|null, aboveLevel20: 'breaks'|'lost', source, evidence,
      listedAs?: name },                       // a row of a set of pieces, below
    { kind: 'converted', items: [name], to: [name], plusPriceOf: name|null, source, evidence },
    { kind: 'rebuy',   items: [name], price: int, source, evidence },
    { kind: 'perdu',   items: [name], price: int, source, evidence },
    { kind: 'kept',    items: [name], source, evidence }
  ],
  keepValues: [{ items: [name], value: int, source, evidence }],
  keepByBroken: [{ items: [name], source, evidence }],
  lockedMangled: [{ items: [name], source, evidence }],
  mangledRepair: 500000,
  alwaysLost: [{ items: [name], note: 'lootingBag'|'runePouch'|'ether', source, evidence }]
}
```

`source` is the wiki page (or pages) a row was read from, `evidence` the ids of Appendix D it rests on (ruling 10: citations, no wiki sentence in the table).

- `broken`: the 59 rows of the table "PvP breakable items" of the page "(broken)", one per item cell of the table, with its column about level 20 (`breaks` for {{Yes}}, `lost` for {{No}}). `plusPriceOf` is "Ancient staff" for the four sceptres, whose repair cost is 200,000 plus that price. Three rows of the page name a set of pieces that is no item: "Decorative armour" (the gold Castle Wars pieces: helm, full helm, platebody, platelegs, plateskirt, shield, sword and boots), "Decorative magic armour" (hat, top, legs) and "Decorative ranged armour" (top, legs, quiver). Such a row has `listedAs`, the name the page gives it, and lists the pieces' item pages, each of which has a broken version.
- `converted`: Slayer helmet and Slayer helmet (i) to Black mask; Black mask (i) to Black mask; Magic shortbow (i) to Magic shortbow, with `plusPriceOf` "Magic shortbow scroll" (the scroll cannot be got back, I15; the plan's D27); Berserker ring (i) to Berserker ring; Ring of suffering (i) to Ring of suffering (the page "Ring of suffering (i)" holds the (ri) versions as well, which no page of their own has); Crystal helm, body and legs to Crystal armour seed. Every other converted row has `plusPriceOf` null. The other imbued rings can be added once their pages are read; the table must not grow by analogy.
- `rebuy`: Barrows gloves 130,000; Rune gloves 6,500; Ring of shadows 75,000.
- `perdu`: one row per line of the table "Eligible items" of the page Perdu, 54 rows. Perdu names a family once ("Ardougne cloak", "Explorer's ring", "Rada's blessing" and nine more); the row lists every member (Ardougne cloak 1 to 4). Ava's assembler and the Imbued Guthix, Saradomin and Zamorak capes stand on Perdu's list and in "(broken)": they are `broken` rows only (the table's loss asks the `broken` row first, section 5.2), and the check of Perdu's list accepts their lines.
- `kept`: Salve amulet(ei).
- `keepValues`: Avernic defender 600,000; Barrows gloves 74,400.
- `keepByBroken`: the 24 pieces of Ahrim, Dharok, Guthan, Karil, Torag and Verac, compared by the price of the broken version of their page (K9; the plan's D8).
- `lockedMangled`: Ancient sceptre. The one item of the list of "(l)" that is neither a `lost` broken row nor a rune pouch: its locked copy is mangled and costs 500,000 to repair (I32; the plan's D25). The unlocked Ancient sceptre has no row.
- `alwaysLost`: Looting bag (`lootingBag`); Rune pouch and Divine rune pouch (`runePouch`); the six weapons of condition-table row 8 and the Bracelet of ethereum (`ether`). These rows choose the warnings `RISK_INV_LOOTING_BAG`, `RISK_INV_RUNE_POUCH` and `RISK_ETHER`; they change no pick.

`validateDeathItems` in `src/shared/data/validate.js`, run by `scripts/data/validate-curated.mjs` against the three pages saved in this design's folder: the shape of every row; every name resolves; no name stands in two entries (the rows, `lockedMangled` and `alwaysLost`), and no id that no name names directly is reached through the families of two entries; every `to` item and every `plusPriceOf` can be traded; every `keepByBroken` item and every piece of a set row has a broken version. Against the pages: the `broken` rows equal the parsed table of "(broken)" in names (`listedAs` for a set), costs, `plusPriceOf` and the level column; every line of Perdu's list is a `perdu` item, the family of `perdu` items (the line's name, a space and a tier number: every tier the item index knows is listed, at the line's price), or an item of a `broken` row, every `perdu` item stands on the list, and no `perdu` row names a family itself; every entry of the list of "(l)" maps to a `broken` row that is `lost` above level 20, to the `runePouch` row of `alwaysLost`, or to an item of `lockedMangled`. An entry maps through its own ids ("Void knight top (l)(or)" is 27000 on the page "Void knight top (or)", which the alias map sends to the Void knight top), else through the family of its name without "(l)". On the saved pages the 30 entries map as 27 lost rows (the nine "(l)(or)" through the family), the two rune pouches and the Ancient sceptre. The pages' first readers were the simulation's (`scripts/death-table.mjs`); the validator has its own (`brokenTable`, `perduLines`, `lockableItems`).

`item-conditions.json` row 8 is unchanged. Its footnote "not verified, see §20.2" can go: the six item pages were read (I21) and all six state the 50% bonus inside the Wilderness and the loss of ether.

### 7.3 Datasets

- **Item index.** The select of §3.3 gains `'value'`. The request form was run on 2026-10-13: four requests, 16,900 rows, 2.26 MB. 16,042 of the 16,043 numeric ids carry a value, and all 10,445 untradeable ids among them do. `ItemRow` gains `value: number|null`, the index gains `valueOf(id)`. Validation: at least 15,000 rows carry a number. A cache written before the change has no values; the item index is then fetched again on the next start.
- **Curated-source pages.** The request of §3.4 gains the titles `(broken)`, `(l)` and `Perdu` (8 titles in one request). Validation: "(broken)" has a table with at least 50 rows under the heading "PvP breakable items"; "Perdu" has at least 50 `StoreLine` entries.
- **Prices.** No change.
- The stable copy of the saved data has no `value` field. The four answers with it are in `wiki/req3-bucket.json` and `wiki/req-bucket-5000.json`, `-10000.json`, `-15000.json`, and `wiki/item-values.json` is the id-to-value map made from them. The dry run needs them, or a refreshed copy.

### 7.4 Setup result

```
SetupCall   + risk: null | { zone, kept: 0|1|3|4, limit: 10000|25000|50000|100000, on: boolean }   // null: no Wilderness activity; on: the switch (ruling 4)
              wilderness: boolean                                         // unchanged meaning; true for zone 'in' and a Krystilia task
SetupResult + risk: null | {
                zone, kept, limit, on,
                active: boolean,                          // the rule of section 5.6 ran
                why: null | 'off' | 'noPrices' | 'noTable' | 'recommended' | 'example' | 'bankUnknown',   // 'off': the switch is off; the figure is still given
                total: number|null,                       // the figure; null where there is none (below)
                keptItems: [{ place: wornSlot|'special', ownedId, name, loss, basis, to: [name]|null, keepValue, designated: boolean }],
                lost: [the same, for what is not kept],
                notCounted: [name], gone: [name],         // of lost: a loss not known; lost for good
                leftOut: [{ ref, ownedId, loss, basis, cause }],   // special-attack weapons not carried (the plan's D19)
                requiredUnkept: [{ slot, name, gp }]      // items of locked slots worn over the limit and not kept (the plan's D26)
              }
SlotBank    pick + risk: null | { loss, basis, to, plus, keepValue, limitValue, kept: boolean, designated: boolean, assumed: boolean }
SlotRecommended alt + risk: null | { loss, basis, to, plus, keepValue, reason }   // for a Wilderness activity, found or not
```

- `risk` is present exactly when the call has a risk profile (section 7.9), and is that profile's.
- `active` is true in bank mode with a known bank, prices and the death table while the switch is on. With the switch off (ruling 4) `risk` has `active: false`, `why: 'off'`, and `total`, `keptItems`, `lost`, `notCounted` and `gone` of the normal picks, none of them `designated`.
- No figure (the plan's D28): without the `prices` dataset (`why: 'noPrices'`) or without the death table (`why: 'noTable'`), whatever the switch says, `total` is null, every list is empty and no pick carries `risk`; the notes are `WILDERNESS_BOSS` or `WILDERNESS_TASK`, `RISK_MODE_OFF` with the switch off, `RISK_NO_PRICES` where prices are missing (never for a missing table, which is a fault: the line "risk table" of section 7.9), `RISK_KEPT_RULE`, `RISK_CHECK_GAME` and `RISK_PVM_DEATH`. Nothing is picked, and so there is no figure either, for an example loadout in bank mode (`why: 'example'`: the notes of Recommended mode) and while the bank is not known (`why: 'bankUnknown'`: the zone note alone; the setup is blocked).
- In Recommended mode `risk` is present with `active: false`, `why: 'recommended'`: the notes `WILDERNESS_BOSS` (or `WILDERNESS_TASK`), `RISK_KEPT_RULE` and `RISK_CHECK_GAME` are shown, no figure, and every alternative of a Wilderness table that names an item or a group shows what it costs to lose, found or not (ruling 9; §8.7 of the amendment says so too; the plan's D29): an item by its found copy, else by the item its name names; a group by its found member, else by the item it is shown by, as `tradeOf` answers for a group's price; `reason` is its loss line (`RISK_LOSS`, `RISK_LOSS_PRICE` or `RISK_LOSS_UNKNOWN`), null where no sentence is true of it (a repair or a conversion whose price is missing). An alternative of kind `text` (a name that is no item, "Warm clothing") has `risk` null: it names nothing to lose. Without prices or the death table every `risk` is null (D28). The field `price` of an alternative keeps its meaning (the price of an item that was not found); the sketch's point 6 assumes that Recommended mode shows a price on every row today, which it does not.
- The reasons of section 6 go where §4 already has places: setup-level ones in `notes` (after the task's first note, in the order of section 6.1, before `CLASS_CANNOT_HARM`), details in `details`, skip reasons in `skipped`, warnings in `warnings`; a carried special-attack weapon's details in its `reasons`, an inventory's in its `risk.notes` (section 7.5).

### 7.5 Inventory

`annotateInventory` is unchanged in what it decides. For a call with a risk profile whose switch is on, in bank mode, with prices and the death table, the result gains `risk: { total: number, notes: [Reason] }` (null otherwise; as built by the plan's task 6, which also leaves out of `total` and of `RISK_INV_ITEM` a line of a special-attack weapon the setup carries, since the figure counts it):

- `total` and `RISK_INV_TOTAL`: the sum over the lines of price times `min(need, have)`, for found items with a price.
- `RISK_INV_ITEM` for every found line whose single item has a limit value above the limit. In the saved data 8 of the 24 wiki inventories of the eleven bosses hold a single item worth 14.6M gp or more (`scripts/c-inv.mjs`): a Saturated heart (88.5M gp) in "Magic" of Callisto, in the inventory of Scorpia and in "Dragon Hunter Wand" of the King Black Dragon; a Voidwaker (43.7M) in "Melee" of the Chaos Elemental; a Dinh's bulwark (14.6M) in "High-risk" of Calvar'ion, in "Ranged" and in the loose inventory of Venenatis, and in the inventory of Vet'ion.
- `RISK_INV_LOOTING_BAG` when a cell names the Looting bag (18 of the 24 inventories do), `RISK_INV_RUNE_POUCH` when one names a rune pouch (none of the 24 does today; two pages name a locked divine rune pouch in their text).
- A special-attack weapon that step 10 left out is not added as an `INV_SWITCH` line, and a cell that names it keeps `INV_SWITCH`; its `RISK_INV_ITEM` stands among the inventory's `risk.notes`, which the panel draws under the grid (the plan's 5.7 and 5.9).

The setup's figure and the kept items do not include the inventory. `RISK_EXCLUDES` says so, and `RISK_INV_ITEM` says when that matters.

### 7.6 Summaries, default variant and the boss list

The account build of `engines.js` holds no prices on purpose, and the boss list is built from it. The risk rule needs prices. So:

- **Boss list.** A row gains `wilderness: null | { zone, minLevel, maxLevel }`, and the renderer draws a mark on it: "Wilderness" for `in`, "Through the Wilderness" for `approach`. The row shows no gp figure: the list must not be rebuilt every five minutes with the prices, and a figure without its notes would mislead. The gear line of the row (`GEAR_OK`, `GEAR_GAP`, `MISSING_REQUIRED`) still judges what the bank holds, by the walk without the risk rule. A Wilderness boss gets no caution for being one; otherwise all eleven would drop out of "ready".
- **Setup view.** For an activity with a risk profile, `setup()` builds the summaries with the context that has prices and with the risk profile, keeps them with the setups of that price fetch, and uses them for the strip, the default variant and `VARIANT_DEFAULT`. The cache key of a setup gains `kept`, `limit` and the switch.
- The strip of a Wilderness boss can therefore show other counts than the gear line of its list row. Both are true of what they describe.
- Prices move every five minutes, so an item priced within a few gp of the limit can change sides between two openings of a setup. That is accepted and not hidden: the slot says the price it used.

### 7.7 Settings and preload

`DEFAULT_SETTINGS` gains `wildernessKept: 3` and `wildernessLimit: 25000` (ruling 1), and the remembered switch of ruling 4. `settings.set(patch)` accepts `wildernessKept` (one of 0, 1, 3, 4; ruling 5) and `wildernessLimit` (one of 10,000, 25,000, 50,000 and 100,000; ruling 1) and refuses anything else. A change of either, or of the switch, gives a new setup. Where the switch is remembered, and in what shape, is the plan's (its D5). `account.manual` gains `wildernessTask: { [lower-case category]: boolean }` for the switch of section 3.3, once the plan's question Q1 is answered yes.

### 7.8 Where the rule lives in the code

- `src/shared/setup/risk.js` (new): `riskOf(ctx, id)` gives the two numbers of section 5.2 from `ctx.prices`, the death table and `index.valueOf`; `riskProfile(call, settings)`; `summariseRisk(selection, …)` gives `SetupResult.risk` and the setup-level reasons.
- `select.js`: `createWalk` takes the risk profile. `judge` gets one more veto after the found copy is known (steps 3 and 7). `fillCandidates` filters by wearable and cheap. `decideSets` answers "no set" (step 1). `run` is called twice: once to learn `best` and `cheap` per slot (no explanations), then, with the keepers fixed, once more with explanations. `carried` applies step 10.
- `buildSetup.js`: `notesOf` adds the notes in the order of section 6.1; `checkSetup` gains the invariants of section 7.9; `summariseVariants` passes the profile through.
- `recommended.js`: `altView` adds `risk`.
- `inventory.js`: section 7.5.
- `engines.js`: the zone into `call.wilderness` and `call.risk`; section 7.6.

Two walks of one variant stay far inside the 100 ms budget of the dry run: listing every candidate of every slot of one variant, which is some dozens of walks, took the simulation 4 to 23 ms.

### 7.9 Self-check invariants

Added to `checkSetup` and so to `engines.selfCheck`, for every setup with `risk.active`. Each is a line "risk <n>: …" of `checkSetup`, n its number here (the plan's 5.7):

1. No picked or carried item has the loss basis `gone`, but in a slot a row of required items locks, where `RISK_GONE_WORN` names it.
2. No picked or carried item has an unknown loss and a keep value above the limit or unknown.
3. Every worn pick except the weapon, and every carried item, is either in `risk.keptItems` or has a limit value at most the limit. An item of a slot a row of required items locks may be more and not kept exactly when `RISK_WEAPON_UNKEPT` of the form `required` (or, for an item lost for good, `RISK_GONE_WORN`) names it and no candidate of its slot, the row's found entries, is wearable and cheap (the plan's D26). Ammunition a weapon fires is held against the limit by the price of 100 (Appendix F.12): within it; or `RISK_AMMO` with `over` names it, no candidate of the kind found is within it and none with a price costs less; or it has no price, `RISK_AMMO_NO_PRICE` names it, and no candidate of the kind found has one. The candidates are the walk's: the listed copies of the kind, else the fills of it.
4. `risk.keptItems` are exactly the `kept` items with the highest keep value among everything worn (without the ammunition) and carried, by the tie rule of step 11, and every item with `designated: true` is among them.
5. No item outside `risk.keptItems` has a keep value above 80% of the lowest keep value among the designated items, but the weapon and an item of a slot a row of required items locks (step 8 and step 2 may leave those unkept).
6. `risk.total` equals the sum of the known losses of everything worn and carried outside `risk.keptItems`, and `risk.notCounted` names exactly the items among them without a known loss, but what is lost for good (`risk.gone`); `RISK_TOTAL` and `RISK_NOT_COUNTED` say the same, and every pick says what `riskOf` says it risks.
7. No piece of a set of the condition table is picked, but of a set a row of required items locks.
8. At most `kept` worn or carried items have a limit value above the limit, the weapon included. The weapon and each item of a slot a row of required items locks that invariant 3 excuses may be more, each named by `RISK_WEAPON_UNKEPT` (the weapon by the form without `role` or of the role `cheapest`, exactly when it is over the limit and not kept). At kept 0 the weapon is excused only as step 3 wears it (Appendix F.11): where a listed weapon is found, none found costs the limit or less, none costs less to lose and the note is of the role `cheapest`; where none is found, no fill among what is cheap exists and the note has no role. The role `cheapest` stands at kept 0 alone. `RISK_MODE` stands exactly where the rule ran, and names in `required` the items `RISK_WEAPON_UNKEPT` names as needed.
9. `RISK_TOTAL` never stands without `RISK_EXCLUDES` and `RISK_CHECK_GAME`; `RISK_ASSUMED_VALUE` stands on every designated pick whose basis is `converted` and whose keep value is the price of what it turns into.
10. A slot that is empty with why `riskLimit` has no wearable cheap candidate that the order check of step 7 lets through: building the slot's candidates again finds none. (A cheap candidate worth more than 80% of the cheapest keeper is passed over with `SKIP_RISK_ORDER` and may leave the slot empty, as S15 has it.)

With the switch off (`why: 'off'`, ruling 4; lines "risk off") invariants 4, 6 and 9 hold for the normal picks, `RISK_MODE_OFF` stands, no item is `designated`, and every worn or carried item of the basis `gone` that is not kept is named in `RISK_GONE_WORN` and in no figure.

Without a figure (`why` `noPrices`, `noTable`, `recommended`, `example` or `bankUnknown`; the plan's D28): no `RISK_TOTAL`, `total` null, `keptItems` and the other lists empty, and no pick carries `risk`; `RISK_NO_PRICES` stands exactly with `noPrices` in bank mode.

A call with a risk profile and no death table is a fault (the line "risk table"): the app ships the table.

As built (the plan's task 9, its D22 and 5.10). The dry run holds every setup of the eleven bosses with a zone and of the 37 categories Krystilia assigns, for each of the four synthetic banks and at 17 settings, to a check of its own that works the two numbers of section 5.2 out without `risk.js`: from the death table, the item rows with their values, the equipment rows, the alias map (a name's family, the plan's D25) and the prices. Its faults are those of the invariants above that a check of one setup can see, and two that only a pass can: a setup of a Wilderness activity without its risk or with another zone or other settings than asked for (`riskMissing`), and a code of this section on a setup of a boss without a zone (`riskWhereNone`). It differs from the invariants in three places, each as the code does it: invariant 5's exemption (the weapon, an item of a slot a row of required items locks) applies to the margin and not to an item worth more than the cheapest keeper, which no setup may have; the exemption of invariants 3 and 8 for a locked slot reads the table of required items against the bank by the dry run's own reading; and the worth of an inventory below a setup (one that belongs to no variant) counts a special-attack weapon the setup carries, since `otherInventories()` annotates such an inventory with no weapon carried. A golden table of three setups of Appendix B (Vet'ion and Callisto with the mid bank, Calvar'ion with the late bank, the rule as section 5.4 states it, the blessing in the ammunition slot counted) holds on the saved data and on the fixture slices. On the saved data the pass finds no fault for any bank.

For every setup (lines "risk zone"): a result has `risk` if and only if its call carries a risk profile, and it is that profile's; a profile is for the call's own zone, which is not null; without it no reason whose code begins with `RISK_` or `SKIP_RISK_`, and no `WILDERNESS_BOSS`, is present anywhere in the result (`WILDERNESS_TASK` is the task's and stands only on a task of Krystilia's); `call.wilderness` is true exactly for zone `in` and a Krystilia task; `why` is what the mode, the bank, the variant, the death table, the prices and the switch make it. That every call with a zone carries a profile is the engines' to give (the plan's task 7) and the dry run's to check (its fault `riskMissing`): `checkSetup` sees one call. In Recommended mode the rows still equal the parsed table, and every alternative of kind `item` or `group` says what it costs to lose, as section 7.4 says, while one of kind `text` says nothing (the line "risk rows"). An inventory's `risk` is held by `checkInventory` (lines "inventory <n>, risk: …"): present exactly as section 7.5 says, its total the worth of the found lines, one `RISK_INV_ITEM` per found line over the limit in the form what is known of it asks for, the looting bag and the rune pouch said exactly where a cell names one.

## 8. Tests to write first

New fixture pages, cut by `scripts/fixtures/cut-setup-fixtures.mjs`: `Vet'ion/Strategies`, `Callisto/Strategies`, `Chaos Elemental/Strategies`, `Crazy archaeologist/Strategies`, `King Black Dragon/Strategies`, with the price, mapping, item-row (with `value`) and monster rows their items need, and the pages "(broken)" and "Perdu" for the table check. The expected items below are those of the simulation; where a sum is named, the test adds the fixture prices of the named items, it does not hard-code a figure.

**Values (`risk.js`)**

| # | Input | Expected |
| --- | --- | --- |
| V1 | Fire cape | basis `repair`, loss 150,000, keep value = its `value` |
| V2 | Fighter torso | basis `gone`, not wearable |
| V3 | Fighter torso (l); beside it the Fire cape (l) and the Avernic defender (l) | Fighter torso (l): basis `mangled`, loss 500,000. Fire cape (l): basis `repair`, loss 150,000; Avernic defender (l): basis `repair`, loss 600,000, keep value 600,000 (a locked copy of an item that breaks costs its repair, `wiki/_l_.wiki.txt:12`, the plan's D7) |
| V4 | Avernic defender | loss 600,000, keep value 600,000 (not its `value` of 2,500,000) |
| V5 | Barrows gloves | basis `rebuy`, loss 130,000, keep value 74,400 |
| V6 | Salve amulet(ei) | basis `kept`, loss 0 |
| V7 | Slayer helmet (i) | basis `converted`, loss and keep value = price of Black mask, `assumed` true |
| V8 | Toxic blowpipe, charged copy | basis `price`, loss = price of the empty blowpipe |
| V9 | Dharok's greataxe, undamaged | loss = its own price, keep value = price of "Dharok's greataxe 0" |
| V10 | Ardougne cloak 2, Explorer's ring 2, Rada's blessing 4 | basis `perdu`, loss 200 (the family-name trap) |
| V11 | Elidinis' ward (f), Ferocious gloves | basis `unknown`. The ward (value 5,750,000) is not wearable at any limit offered; the gloves (value 100,000) are not wearable at 10,000 to 50,000 and wearable at 100,000, where a pick of them is named in `RISK_NOT_COUNTED` (the proposal tested "no limit" here, which ruling 1 does not offer) |
| V12 | Any untradeable item with an index that has no `value` | keep value unknown, not wearable |

**Catalogue**

| # | Input | Expected |
| --- | --- | --- |
| C1 | The table against the saved pages | 10 rows `in`, 1 `approach`, 60 null; `checkTable` has no problem |
| C2 | The King Black Dragon typed as `in` | `checkTable` reports check 3 |
| C3 | The Corporeal Beast typed as `in` | `checkTable` reports checks 1 and 2, and check 3 too, since Krystilia assigns none of its rows; typed as `approach`, checks 1 and 2 alone |
| C4 | `call.wilderness` | true for Vet'ion, false for the King Black Dragon and for Zulrah |

**Selection (mid bank unless said; 3 kept, limit 25,000)**

| # | Input | Expected |
| --- | --- | --- |
| S1 | Vet'ion "Melee" | Weapon Abyssal whip, designated. Shield Dragon defender, designated, `RISK_KEPT` with gain 6, metric "strength bonus", over "Unholy book". Hands Barrows gloves, designated, gain 6 over "Combat bracelet". Head Proselyte sallet with `SKIP_RISK_LIMIT` for Helm of Neitiznot. Cape Ardougne cloak 2 with `SKIP_RISK_LIMIT` (basis `repair`) for Fire cape. Body Black d'hide body with `SKIP_RISK_GONE` for Fighter torso. Feet Rune boots, ring Explorer's ring 2, neck Salve amulet(ei), legs Black d'hide chaps. `risk.total` = the losses of sallet, cloak, body, chaps, boots, ring and blessing (the simulation's 22,800 gp is this sum without the blessing). No empty slot. |
| S2 | The same with today's code path (no risk profile) | Fighter torso, Fire cape, Dragon boots and Berserker ring are picked, and the Helm of Neitiznot: the test pins that the rule changes exactly these five slots (head, cape, body, feet, ring; the helm, at 44,800 gp over the limit, adds less than the keepers) |
| S3 | Callisto "Magic" | Designated: Trident of the Seas, Occult necklace (gain 5, "magic damage", with a percent sign in the sentence), Ahrim's robetop. Legs Black d'hide chaps, not Ahrim's robeskirt. No Fighter torso anywhere (the sketch's trap). |
| S4 | Artio "Ranged" (page not in the fixtures: use a synthetic page with a row-5 Magic shortbow (i)) | Re-derived by the plan's D27: the bow costs the plain Magic shortbow and the Magic shortbow scroll to lose, about 50,600 gp at the saved prices. At 25,000 gp the weapon is designated and no slot is emptied because of it; at 100,000 gp it is under the limit and not designated, and again nothing is emptied because of it (the simulation's "the weapon is not designated, three other picks are kept" priced the plain bow alone) |
| S5 | Late bank, Calvar'ion "Melee" (synthetic page or the saved one) | Designated: Scythe of Vitur, Ultor ring (gain 12 over an empty slot), Torva full helm (gain 8). Infernal cape passed over with `SKIP_RISK_GONE`, Ferocious gloves with `SKIP_RISK_UNKNOWN`. Body, legs, hands, feet and cape empty with why `riskLimit`; the body's `RISK_BUY` names Black d'hide body first. `risk.total` is the 200 gp of Rada's blessing 4 at Perdu (the simulation counted no blessing, section 5.1; the plan's D20). |
| S6 | Late bank, Crazy Archaeologist "Magic" | Sanguinesti staff is designated although three Ancestral pieces are worth more (the weapon is never left unprotected). Elidinis' ward (f) is passed over with `SKIP_RISK_UNKNOWN`; the shield is Book of the Dead. |
| S7 | Late bank, Chaos Elemental "Melee" | `special` is empty; `RISK_SPECIAL_LEFT` names Voidwaker and Dragon claws; the inventory cell of the Voidwaker carries `RISK_INV_ITEM` |
| S8 | Late bank, Callisto "Ranged" | No crystal piece is picked; each the walk reaches has `SKIP_RISK_SET` (the helm and the legs; the body's list holds the Masori body (f) first, a keeper); the weapon is the Bow of Faerdhinen; without the profile the crystal set is worn |
| S9 | Kept 4 | One more designated pick than with 3 in S1 and S5; `RISK_PROTECT_ITEM` present |
| S10 | Kept 0, Vet'ion "Melee" | No designated pick; the whip is worn; `RISK_WEAPON_UNKEPT` names it; `RISK_TOTAL` uses the form for 0 |
| S11 | Early bank, a Wilderness table where it holds nothing over the limit (Callisto "Magic"; at Vet'ion its Rune kiteshield, 32,600 gp, is a keeper) | The picks equal those without the profile; no `SKIP_RISK_LIMIT`; three items are kept and carry `RISK_KEPT_FREE`; the figure is the rest |
| S12 | Edge bank (whip, Rune kiteshield, broken copies) | The kiteshield (32,600 gp, over the limit) is kept in a free place, not dropped; the broken Elite void top (l) is not picked (rule 9 of §18.3 still holds) |
| S13 | Limit 50,000 and 100,000 (ruling 1 offers no "no limit") | The Helm of Neitiznot is worn in the head slot at both; the Fighter torso is still passed over with `SKIP_RISK_GONE` at both |
| S14 | Prices dataset missing | The picks of S2; `risk.active` false, `why: 'noPrices'`; the note `RISK_NO_PRICES`; no figure |
| S15 | A synthetic slot whose only two candidates cost 20,000 and 24,000 gp, with a keeper worth 26,000 gp | Both are passed over with `SKIP_RISK_ORDER`, or the keeper is dropped by step 8; never a setup that breaks invariant 5 |
| S16 | A synthetic table with two equal alternatives over the limit and one place | The first in wiki order is the keeper; the result is the same on a second build (rule 11 of §18.3) |
| S17 | King Black Dragon, a bank with a Viggora's chainmace | The chainmace is not a fill candidate (`call.wilderness` false); `WILDERNESS_BOSS` uses the form `approach`; the two gravestone tabs stay `special` |
| S18 | A bank with a charged Viggora's chainmace at Vet'ion | The weapon is the chainmace, priced by its uncharged version, with `RISK_ETHER` |

**Sentences, Recommended mode, settings**

| # | Input | Expected |
| --- | --- | --- |
| T1 | Every new code, every form | A sentence without an open parameter, the stated provenance and severity; no sentence says what the user owns |
| T2 | `RISK_TOTAL` | Never without `RISK_EXCLUDES` and `RISK_CHECK_GAME` (invariant 9) |
| T3 | Recommended mode, Vet'ion | The rows equal the parsed table; every alternative has `risk`; Fighter torso has basis `gone`; `price` is still null for a found item |
| T4 | A boss outside the Wilderness in both modes | `risk` null; no new code anywhere in the result |
| T5 | `settings.set` | Accepts kept 0, 1, 3, 4 and refuses 2 and 5; accepts limit 10000, 25000, 50000 and 100000 and refuses 0, null, 30000, −1 and 1.5 (rulings 1 and 5) |
| T6 | Boss list | The eleven rows carry `wilderness`; no row carries a figure; the state of a Wilderness boss is what it is without the mark |
| T7 | Setup view of a Wilderness boss | The strip's counts, the default variant and `VARIANT_DEFAULT` come from the risk-aware picks; a change of the limit gives a new result |
| T8 | `validateDeathItems` against the two fixture pages | No problem; a repair cost changed by hand is reported; a `perdu` row with the family name instead of its members is reported |
| T9 | The switch "Wilderness risk mode" off for Vet'ion (ruling 4) | The picks of S2; `risk.why` 'off'; `RISK_MODE_OFF`; the figure of the normal picks with the Fighter torso named in `RISK_GONE_WORN` and in no figure; nothing designated; Callisto's setup is still picked for risk |

## 9. What the sketch gets wrong or leaves out

Numbered by the sketch's points where one applies.

1. **(Point 1) The King Black Dragon is not in the Wilderness.** It needs a second zone: the risk rule applies, the Wilderness weapons do not. The list of "the Wilderness bosses of the catalogue" has to be typed and checked; no single field of the data gives it (section 3.2).
2. **(Point 1) Krystilia is known from the exporter only.** With the RuneLite config the master is null, and the level of her tasks is never known.
3. **(Point 2) The skulled values can be stated correctly** and should be offered: the wiki gives all four numbers in one sentence.
4. **(Point 3) "The weapon first" is wrong as a rule of protection.** What is kept is decided by value, not by the app. A cheap weapon needs no place and, forced into the set, empties the setup (six slots at Artio). The right rule is that the weapon is never replaced.
5. **(Point 3) "Where the best found pick matters most" has no definition** in an app without DPS. Section 5.6 defines it by the bonus `FILL_STAT` already compares, and labels it an estimate.
6. **(Point 3) "The cheapest wiki-listed item found" fails twice.** By Grand Exchange value the cheapest item is always an untradeable one, including those lost for good. And with a bank of expensive gear the cheapest found item costs tens of millions: the rule needs a limit, and the choice of leaving a slot empty with a hint what to buy.
7. **(Point 3) "Cheapest" is also the wrong order under a limit.** It trades rank and bonus for a few hundred gp. The best-ranked item under the limit avoids that and needs no tie rule.
8. **(Point 3) Enforcing the order is harder than "check".** The game ranks by guide prices and by values of its own. The app needs a margin, a statement of what it assumed, and the advice to check in the game.
9. **(Point 3) The inventory already holds items worth more than the keepers.** Special-attack weapons that bank mode lists under "Carry", and wiki inventory cells such as a Saturated heart at 88.5M gp. Left alone they take the places of the picks marked as protected.
10. **(Point 4) "At risk if you die" names the wrong event.** By the wiki, a death to the boss is a PvM death and sends the items to a gravestone. The figure is the cost of a kill by another player.
11. **(Point 4) Grand Exchange value is the wrong measure of what is lost.** A broken item costs its repair, a locked one 500,000 gp, a converted one what it turns into; some items are gone for good; some are always kept. In the nine mid-bank rows where the two differ, the sketch's figure is between 8% and 66% of the real one.
12. **(Point 4) Grand Exchange value is also the wrong measure of what is kept.** An untradeable item with a high value takes a kept place (K5). At the Crazy Archaeologist with the late bank that alone moves 4.4M gp into the loss.
13. **(Point 5) Untradeable items need more than a warning line.** The wiki's rule is not simple, but its three large classes are tables that can be read and checked: breakable with a cost, lost above level 20 unless locked, and Perdu's list. Without them the app goes on picking, as it does today, a Fighter torso in the Melee tables of four of the ten bosses with the mid bank and an Infernal cape in those of five with the late bank.
14. **(Point 6) Recommended mode does not show a price on every row today.** It shows the price of items that were not found (`recommended.js`, and `checkRecommended` faults a price on a found item). For a Wilderness boss the loss of a found item is exactly what the reader needs; section 7.4 adds it as a separate field.
15. **Left out: the level-20 line.** All ten bosses are above it. It decides whether an item breaks or is gone.
16. **Left out: locked items.** A copy with "(l)" in its name is a different item id with a different loss.
17. **Left out: sets.** A crystal or Void set would take the places of the kept items; today's bank mode wears crystal armour at Callisto with the late bank.
18. **Left out: Barrows equipment** is compared by its broken version's value.
19. **Left out: revenant ether, the looting bag, the rune pouch, the lair fee.** Each is lost by a rule of its own, whatever is kept.
20. **Left out: ammunition and stacks.** Their cost hangs on a quantity the app does not know and on a rule the wiki does not state.
21. **Left out: the item index has no `value`.** The rule cannot be built without that field. The request was run and works.
22. **Left out: the boss list is built without prices.** A figure in the list, or summaries that follow the risk rule, would force the list to be rebuilt with every price fetch.
23. **Left out: the user's premise holds only while not skulled.** The setup must say so, and name skull prevention.
24. **Left out: the saved data is older than the rules.** The reworks of May and June 2026 changed the death rules; the app's sentences must rest on pages read after them, and the curated pages must be watched for new revisions.

## 10. Not verified, and what the app does about it

| # | Not verified | Behaviour |
| --- | --- | --- |
| 1 | Whether each piece of a stack counts as one of the K items | Ammunition and runes are in no figure and no kept set. `RISK_AMMO` gives the price of one piece. No sentence says how a stack is kept. |
| 2 | What "effective Grand Exchange value" is for a charged or imbued item | A charged item is ranked by the price of its tradeable version, an item of kind `converted` by the price of what it turns into. A designated pick of kind `converted` carries `RISK_ASSUMED_VALUE`. `RISK_CHECK_GAME` is on every setup. |
| 3 | The game's value of an untradeable item where the wiki gives none | The item's own `value`. Only the two figures the wiki states are typed over it. |
| 4 | Guide price against the app's live price | The margin of 1.25 between a keeper and anything at risk (invariant 5). `RISK_TOTAL` says "about" and "at GearScape's prices". |
| 5 | What a player kill does to an untradeable item outside the table | Its loss is unknown. It is worn only if the game values it at the limit or less, and then named in `RISK_NOT_COUNTED`; otherwise it is passed over with `SKIP_RISK_UNKNOWN`. The app never calls such an item kept, lost or free. |
| 6 | Whether an item of Perdu's list is really lost on a player kill | Counted at Perdu's price, which the wiki says is more than its source asks. The sentence says "if you lose it". |
| 7 | The Salve amulet other than (ei) | No row. They follow behaviour 5 (their value is 300, so they are worn and named as not counted). |
| 8 | What a kept item keeps (charges, imbue) beyond the three stated cases | Nothing is said. `RISK_ETHER` is the one warning. |
| 9 | Smite and running out of Prayer | `RISK_PROTECT_ITEM` says only that the prayer must be active, and where it does not work. |
| 10 | The cost of getting items back after a PvM death in the Wilderness | `RISK_PVM_DEATH` names the gravestone and the deleted food. No fee is printed. |
| 11 | The Wilderness level of a Krystilia task | The rules of above level 20 are applied. Every sentence about them contains "above level 20 Wilderness", so it is true at any level. |
| 12 | The other imbued rings, Ferocious gloves, Elidinis' ward (f), Iban's staff (u) | No row. Behaviour 5; with the default limit they are passed over. |
| 13 | Whether the lair fee is reduced for this account | Nothing is said: the fee is not stated at all (ruling 8). |
| 14 | That the exporter's master name for Krystilia reads "Krystilia" | Compared without regard to case, as §11.1 does for masters. Not observed in a live file. |
| 15 | The rule itself against a real account | Not tested on real data. The synthetic banks hold no Wilderness weapon and no cheap gear in the late bank; the first test with the user's bank should look at exactly those two. |

## 11. Decisions (the project lead's rulings of 2026-10-15)

The proposal asked for ten decisions here. The project lead ruled on each (`E:\Koding\gearscape-saved-2a\wilderness\RULINGS.md`); the rulings are binding, and the sections above were brought in line with them where they offered a choice. Rows 11 to 15 are the rulings on the questions Q1 to Q5 of the plan, given on 2026-10-15 after the review of the built work and built by task 1 of the stage 3b part 1 plan (`2026-10-15-gearscape-stage-3b1-progress.md`). The user's own words for the feature: "Wilderness bosses should be handled, since it can get expensive to risk as much gear as you picked. It should be as cheap as possible and only 3 items, because if you die you still keep the 3 best items."

| # | The question | Ruling | Where it is applied |
| --- | --- | --- | --- |
| 1 | The default limit: 25,000 or 50,000 gp | **25,000 gp per item by default**, as a setting the user can change: 10,000, 25,000, 50,000 or 100,000 gp. The user asked for "as cheap as possible"; 25,000 is the lower of the two proposed defaults. There is no setting without a limit. | Sections 0, 1, 5.5, 5.6, 5.7, 6.1 (`RISK_MODE`), 6.7, 7.4, 7.7, 8 (S13, T5) |
| 2 | Best-ranked under the limit, or cheapest | **The best wiki-ranked item under the limit**, not the literally cheapest. The limit is what the user tunes. | Section 5.6, step 7, as proposed |
| 3 | What is kept: by damage bonus or by price | **Keepers by damage bonus over the slot's cheap choice**, labelled an estimate (`RISK_KEPT` is ESTIMATE), as proposed. | Section 5.6, step 5; section 6.2 |
| 4 | The King Black Dragon | **The risk rule on, Wilderness weapons off**, as proposed, with a sentence saying that the risk is on the way to the lair (`WILDERNESS_BOSS`, form `approach`). Besides, **every Wilderness setup gets a switch "Wilderness risk mode"**, on by default and remembered per activity, so the user can see the normal setup. | Sections 0, 3.4, 5.6 ("Risk mode off"), 6.1 (`RISK_MODE_OFF`, `RISK_GONE_WORN`), 6.2 (`RISK_LOSS` form `gone`), 6.7, 7.4, 7.7, 7.9, 8 (T9) |
| 5 | Skulled values in the setting | **Offered** (0 and 1 kept), since the wiki states them plainly. The default stays 3. | Sections 5.7, 6.7, 7.7 |
| 6 | Sets | **No sets in version one.** Crystal armour with the Bow of Faerdhinen is recorded as the first candidate for later: a real four-item setup with K = 4, which the wiki lists at Artio. The set alternative (plan of 2026-10-16, D19) keeps this: no set tab and no "Void with switches" for any call with a risk profile, with the switch on or off. | Section 5.6, step 1, as proposed; the plan's deferred work; the set alternative plan, D19 |
| 7 | Items never worn, not even as keepers | **Never-worn items are passed over even as keepers**: an item lost for good (an unlocked Fighter torso or Infernal cape) and an untradeable item over the limit with no wiki rule (Ferocious gloves, Elidinis' ward (f)). Each gets its skip sentence (`SKIP_RISK_GONE`, `SKIP_RISK_UNKNOWN`). | Section 5.6, the definition of wearable, as proposed |
| 8 | The two optional lines | **The inventory total: yes**, as a line of its own beside the worn total (`RISK_INV_TOTAL`). **The lair entry fee: no** (`RISK_LAIR_FEE` is not built, and `lairFee` left the boss table). | Sections 2.4, 6.1, 6.6, 7.1, 10 (row 13) |
| 9 | Recommended mode | **A Wilderness table in Recommended mode shows the loss figure on every row**, found or not. §8.7 of the amendment is changed to say so. | Sections 6.2, 7.4; §8.7 of the amendment |
| 10 | Quotes | **Quotes stay as citations** (page, revision, saved line). No wiki sentence is copied into this document; `scripts/evidence.mjs --print` prints them. | Section 2.1, Appendix D, as proposed |
| 11 | Q1 of the plan: a switch "I am doing this task in the Wilderness" for a task whose master the sync does not name | **No switch.** The Wilderness rules apply only when the task's master is Krystilia or its location names the Wilderness; otherwise not. | Section 3.3; Appendix F.13 |
| 12 | Q2 of the plan: the wordings of section 6 with the forms of the review | **As written**, with the forms Appendix F gives. | Section 6, Appendix F |
| 13 | Q3 of the plan: the panel's layout (the plan's D15) | **As built.** | The plan's D15 |
| 14 | Q4 of the plan: the weapon worn over the limit and not kept | **With 0 kept the weapon obeys the limit**: the best listed weapon found under the limit, else the cheapest listed found, with its sentence. With something kept it is never swapped, as before. | Section 5.6 steps 3 and 13, 6.1, 7.9 invariant 8; Appendix F.11 |
| 15 | Q5 of the plan: the ammunition a weapon fires under the rule | **Listed ammunition of which 100 pieces cost the limit or less is preferred**; if none is found, the cheapest listed found, with `RISK_AMMO` saying the cost. | Section 5.6 step 9, 6.3, 6.5, 7.9 invariant 3; Appendix F.12 |

**Scope.** The Wilderness bosses of the catalogue, the King Black Dragon in its own zone, and Slayer tasks from Krystilia. Built after stage 3a, because it changes the same selection code.

## Appendix A. The 71 bosses and the evidence for each

Made by `scripts/b-table.mjs` from the saved data: the section of the page "Boss" the row's `bossPageNames` stand in (below "List of bosses"), whether a strategy page of the row carries the category "Wilderness", whether Krystilia is among `assigned_by` of one of its monster rows, how often the word "Wilderness" stands on its strategy pages, and whether a weapon of condition-table row 8 stands in one of its weapon lists. The last column is the decision of section 3.1.

| Boss | Section of the page "Boss" | Strategy page in the category "Wilderness" | Krystilia assigns its monster rows | "Wilderness" in the strategy pages | Row-8 weapon in a weapon list | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| Abyssal Sire | Slayer bosses | no | no | 1 | yes | none: one way in (the Abyss) passes the Wilderness and skulls; the fairy ring does not |
| Alchemical Hydra | Slayer bosses | no | no | 0 | no | none |
| Amoxliatl | Instanced bosses | no | no | 0 | yes | none |
| Araxxor | Slayer bosses | no | no | 0 | yes | none |
| Artio | World bosses > Wilderness bosses | yes | yes | 10 | yes | **in** |
| Barrows Chests | World bosses | no | no | 0 | no | none |
| Brutus | Instanced bosses | no | no | 0 | no | none |
| Bryophyta | Instanced bosses | (no strategy page) | no | 0 | no | none |
| Callisto | World bosses > Wilderness bosses | yes | yes | 14 | yes | **in** |
| Calvar'ion | World bosses > Wilderness bosses | yes | yes | 15 | yes | **in** |
| Cerberus | Slayer bosses | no | no | 0 | no | none |
| Chambers of Xeric | (no row) | no | (no monster rows) | 0 | no | none |
| Chambers of Xeric: Challenge Mode | (no row) | no | (no monster rows) | 0 | no | none |
| Chaos Elemental | World bosses > Wilderness bosses | yes | yes | 17 | yes | **in** |
| Chaos Fanatic | World bosses > Wilderness bosses | yes | yes | 11 | yes | **in** |
| Commander Zilyana | World bosses | no | no | 0 | no | none |
| Corporeal Beast | World bosses | no | no | 3 | no | none: the cave is outside the Wilderness and a games necklace teleports into it |
| Crazy Archaeologist | World bosses > Wilderness bosses | yes | yes | 5 | yes | **in** |
| Dagannoth Prime | World bosses | no | no | 0 | no | none |
| Dagannoth Rex | World bosses | no | no | 0 | no | none |
| Dagannoth Supreme | World bosses | no | no | 0 | no | none |
| Deranged Archaeologist | World bosses | no | no | 0 | no | none |
| Doom of Mokhaiotl | Instanced bosses | no | no | 0 | no | none |
| Duke Sucellus | Instanced bosses > The Forgotten Four | no | no | 0 | no | none |
| General Graardor | World bosses | no | no | 0 | no | none |
| Giant Mole | World bosses | no | no | 0 | no | none |
| Grotesque Guardians | Slayer bosses | no | no | 0 | no | none |
| Hespori | Instanced bosses > Sporadic bosses | no | no | 0 | no | none |
| Kalphite Queen | World bosses | no | no | 0 | no | none |
| King Black Dragon | World bosses > Wilderness bosses | yes | no | 24 | no | approach: the lair is outside the Wilderness and is reached only through it |
| Kraken | Slayer bosses | no | no | 0 | no | none |
| Kree'arra | World bosses | no | no | 0 | no | none |
| K'ril Tsutsaroth | World bosses | no | no | 0 | no | none |
| Lunar Chests | World bosses | no | no | 0 | yes | none |
| Mad Angel | Instanced bosses | no | no | 0 | no | none |
| Maggot King | Instanced bosses | no | no | 0 | yes | none |
| Mimic | Instanced bosses > Sporadic bosses | no | no | 0 | no | none |
| Nex | World bosses | no | no | 0 | no | none |
| Nightmare | Instanced bosses | no | no | 0 | yes | none |
| Phosani's Nightmare | Instanced bosses | no | no | 0 | no | none |
| Obor | Instanced bosses | (no strategy page) | no | 0 | no | none |
| Phantom Muspah | Instanced bosses | no | no | 0 | no | none |
| Sarachnis | World bosses | no | no | 3 | no | none: the page names the item Wilderness sword |
| Scorpia | World bosses > Wilderness bosses | yes | yes | 5 | yes | **in** |
| Scurrius | World bosses | no | no | 0 | no | none |
| Shellbane Gryphon | Slayer bosses | no | no | 0 | no | none |
| Skotizo | Instanced bosses > Sporadic bosses | no | no | 0 | no | none |
| Sol Heredit | Minigame bosses | no | no | 0 | no | none |
| Spindel | World bosses > Wilderness bosses | yes | yes | 10 | yes | **in** |
| Tempoross | Skilling bosses | no | (no monster rows) | 0 | no | none |
| The Gauntlet | Minigame bosses | (no strategy page) | no | 0 | no | none |
| The Corrupted Gauntlet | Minigame bosses | (no strategy page) | no | 0 | no | none |
| The Hueycoatl | World bosses | no | no | 0 | yes | none |
| The Leviathan | Instanced bosses > The Forgotten Four | no | no | 0 | no | none |
| The Royal Titans | Instanced bosses | no | no | 0 | no | none |
| The Whisperer | Instanced bosses > The Forgotten Four | no | no | 0 | no | none |
| Theatre of Blood | (no row) | no | (no monster rows) | 0 | no | none |
| Theatre of Blood: Hard Mode | (no row) | no | (no monster rows) | 0 | no | none |
| Thermonuclear Smoke Devil | Slayer bosses | no | no | 0 | no | none |
| Tombs of Amascut | (no row) | no | (no monster rows) | 0 | yes | none |
| Tombs of Amascut: Expert Mode | (no row) | no | (no monster rows) | 0 | yes | none |
| TzKal-Zuk | Minigame bosses | no | no | 0 | no | none |
| TzTok-Jad | Minigame bosses | no | no | 0 | no | none |
| Vardorvis | Instanced bosses > The Forgotten Four | no | no | 0 | no | none |
| Venenatis | World bosses > Wilderness bosses | yes | yes | 23 | yes | **in** |
| Vet'ion | World bosses > Wilderness bosses | yes | yes | 15 | yes | **in** |
| Vorkath | Instanced bosses | no | no | 1 | no | none: the page names Ferox Enclave as a place to restore |
| Wintertodt | Skilling bosses | no | (no monster rows) | 0 | no | none |
| Yama | Instanced bosses | no | no | 0 | no | none |
| Zalcano | Skilling bosses | no | no | 0 | no | none |
| Zulrah | Instanced bosses | no | no | 0 | no | none |

Totals over the 71 rows: in the section "Wilderness bosses" 11; strategy page in the category 11; assigned by Krystilia 10; a row-8 weapon listed 19.

## Appendix B. Simulation: mid and late bank, 3 items kept

Made by `node scripts/d-sim.mjs --cap 25000 --limit 25000 --md`. One table per boss and bank, for the gear table that is the default today.

How to read a table:

- **normal** is bank mode as it is today, with the one difference that the Wilderness is known for the ten bosses fought in it. **S**, **B**, **C** and **R** are the rules of section 5.3: the sketch, a budget of 100,000 gp, a cap of 25,000 gp with the most valuable picks kept, and the recommended rule with a limit of 25,000 gp.
- A name in bold is one of the 3 items the game would keep: the 3 with the highest keep value among everything worn and carried.
- The figure in brackets is the loss of section 5.2, with its basis where it is not a price: what the repair costs, what a new one costs, what Perdu asks, what the killer gets. "GONE" is an item the wiki says is lost for good above level 20 Wilderness. "no price" is an item without a price and without a row in the death table.
- **gp at risk** is the sum of the losses of everything not kept. For S the figure in brackets is what point 4 of the sketch would print for the same picks.
- **coverage** is the coverage of §8.2 of the picks shown, and the number of empty slots other than the ammunition slot and a shield next to a two-handed weapon.
- The lines under a table give what each rule did, the cheapest items the wiki lists for a slot that R leaves empty, and the first wiki inventory of the variant priced.

Prices are the saved live prices of 2026-10-12. The ammunition slot is in no figure.

#### Artio — mid bank — Ranged (the default variant), 3 items kept

Normal picks: total value 3.05M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | Magic shortbow (i) (750, what the killer gets) | **Magic shortbow (i)** (750, what the killer gets) | Magic shortbow (i) (750, what the killer gets) | Magic shortbow (i) (750, what the killer gets) | Magic shortbow (i) (750, what the killer gets) |
| shield | — | — | — | — | — |
| head | **Helm of Neitiznot** (44.8k) | — | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) |
| cape | Ava's accumulator (7.0k at Perdu) | — | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) |
| neck | **Amulet of fury** (2.85M) | **Amulet of fury** (2.85M) | **Amulet of fury** (2.85M) | **Amulet of fury** (2.85M) | **Amulet of fury** (2.85M) |
| ammo | Amethyst arrow (136) | Amethyst arrow (136) | Amethyst arrow (136) | Amethyst arrow (136) | Amethyst arrow (136) |
| body | Black d'hide body (7.4k) | — | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) |
| legs | Black d'hide chaps (2.7k) | — | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) |
| hands | **Barrows gloves** (130k to buy again) | — | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) |
| feet | Mystic boots (5.3k) | **Mystic boots** (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) |
| ring | Explorer's ring 2 (200 at Perdu) | — | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) |
| carried | — | — | — | — | — |
| **gp at risk** | **23.4k** | **0** (the sketch's own figure: 0) | **23.4k** | **23.4k** | **23.4k** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.482, 0 empty | 0.145, 6 empty | 0.482, 0 empty | 0.482, 0 empty | 0.482, 0 empty |

- S sketch: head: Proselyte sallet is worth more than a protected pick; replaced by nothing; cape: Ava's accumulator is worth more than a protected pick; replaced by nothing; body: Black d'hide body is worth more than a protected pick; replaced by nothing; legs: Black d'hide chaps is worth more than a protected pick; replaced by nothing; hands: Barrows gloves is worth more than a protected pick; replaced by nothing; ring: Explorer's ring 2 is worth more than a protected pick; replaced by nothing.
- R limit 25k: head: Helm of Neitiznot kept (+3 ranged attack over Proselyte sallet); hands: Barrows gloves kept (+1 ranged attack over Black d'hide vambraces); neck: Amulet of fury kept (a place was free; it gives no more of either bonus than the cheap choice).
- wiki inventory "Ranged": priced contents 65.2k; gear in it: Phoenix necklace 2.2k; single items over the limit: none; without a price: Royal seed pod, Looting bag.

#### Callisto — mid bank — Magic (the default variant), 3 items kept

Normal picks: total value 4.96M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) |
| shield | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) |
| head | Ahrim's hood (315k) | Ahrim's hood (315k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) |
| cape | Saradomin cape (23.0k at Perdu) | Saradomin cape (23.0k at Perdu) | Saradomin cape (23.0k at Perdu) | Saradomin cape (23.0k at Perdu) | Saradomin cape (23.0k at Perdu) |
| neck | Occult necklace (376k) | **Occult necklace** (376k) | Amulet of glory(1) (10.2k) | Amulet of glory(1) (10.2k) | **Occult necklace** (376k) |
| ammo | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) |
| body | **Ahrim's robetop** (1.25M) | Fighter torso (GONE) | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) |
| legs | **Ahrim's robeskirt** (1.17M) | Black d'hide chaps (2.7k) | **Ahrim's robeskirt** (1.17M) | **Ahrim's robeskirt** (1.17M) | Black d'hide chaps (2.7k) |
| hands | Barrows gloves (130k to buy again) | Barrows gloves (130k to buy again) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) |
| feet | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) |
| ring | Seers ring (790k) | **Seers ring** (790k) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) |
| carried | — | — | — | — | — |
| **gp at risk** | **1.65M** | **488k** (the sketch's own figure: 323k) | **68.3k** | **68.3k** | **60.8k** |
| gone for good | — | Fighter torso | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.653, 0 empty | 0.495, 0 empty | 0.541, 0 empty | 0.541, 0 empty | 0.478, 0 empty |

- S sketch: body: Ahrim's robetop is worth more than a protected pick; replaced by Fighter torso; legs: Ahrim's robeskirt is worth more than a protected pick; replaced by Black d'hide chaps.
- B budget 100k: neck: Occult necklace -> Amulet of glory(1); head: Ahrim's hood -> Helm of Neitiznot; hands: Barrows gloves -> Combat bracelet(1); head: Helm of Neitiznot -> Proselyte sallet.
- R limit 25k: neck: Occult necklace kept (+5 magic damage over Amulet of glory(1)); body: Ahrim's robetop kept (+1 magic damage over Black d'hide body).
- wiki inventory "Magic": priced contents 88.6M; gear in it: Black d'hide body 7.4k, Black d'hide chaps 2.7k, Phoenix necklace 2.2k, Wilderness sword 4 200; single items over the limit: Saturated heart 88.5M; without a price: Royal seed pod, Looting bag.

#### Calvar'ion — mid bank — Melee (the default variant), 3 items kept

Normal picks: total value 5.31M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) |
| shield | Dragon defender (240k to repair) | Dragon defender (240k to repair) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | **Dragon defender** (240k to repair) |
| head | Helm of Neitiznot (44.8k) | Helm of Neitiznot (44.8k) | Helm of Neitiznot (44.8k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) |
| cape | Fire cape (150k to repair) | Fire cape (150k to repair) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) |
| neck | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) |
| ammo | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) |
| body | Fighter torso (GONE) | Fighter torso (GONE) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) |
| legs | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) |
| hands | Barrows gloves (130k to buy again) | Barrows gloves (130k to buy again) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) | **Barrows gloves** (130k to buy again) |
| feet | **Dragon boots** (196k) | **Dragon boots** (196k) | **Dragon boots** (196k) | **Dragon boots** (196k) | Rune boots (6.8k) |
| ring | **Berserker ring** (3.76M) | **Berserker ring** (3.76M) | **Berserker ring** (3.76M) | **Berserker ring** (3.76M) | Explorer's ring 2 (200 at Perdu) |
| carried | — | — | — | — | — |
| **gp at risk** | **568k** | **568k** (the sketch's own figure: 47.5k) | **79.1k** | **39.8k** | **22.8k** |
| gone for good | Fighter torso | Fighter torso | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.661, 0 empty | 0.661, 0 empty | 0.499, 0 empty | 0.420, 0 empty | 0.503, 0 empty |

- B budget 100k: shield: Dragon defender -> Unholy book; cape: Fire cape -> Ardougne cloak 2; hands: Barrows gloves -> Combat bracelet(1).
- R limit 25k: shield: Dragon defender kept (+6 strength bonus over Unholy book); hands: Barrows gloves kept (+6 strength bonus over Combat bracelet(1)).
- the variant has no wiki inventory of its own.

#### Chaos Elemental — mid bank — Melee (the default variant), 3 items kept

Normal picks: total value 4.43M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: Dragon dagger(p++) 17.1k.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) |
| shield | Dragon defender (240k to repair) | Dragon defender (240k to repair) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | **Dragon defender** (240k to repair) |
| head | Helm of Neitiznot (44.8k) | Helm of Neitiznot (44.8k) | Helm of Neitiznot (44.8k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) |
| cape | Fire cape (150k to repair) | Fire cape (150k to repair) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) |
| neck | **Amulet of fury** (2.85M) | **Amulet of fury** (2.85M) | **Amulet of fury** (2.85M) | **Amulet of fury** (2.85M) | Amulet of glory(1) (10.2k) |
| ammo | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) |
| body | Black d'hide body (7.4k) | Proselyte hauberk (7.0k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) |
| legs | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) |
| hands | Barrows gloves (130k to buy again) | Barrows gloves (130k to buy again) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) | **Barrows gloves** (130k to buy again) |
| feet | **Dragon boots** (196k) | **Dragon boots** (196k) | **Dragon boots** (196k) | **Dragon boots** (196k) | Rune boots (6.8k) |
| ring | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) |
| carried | Dragon dagger(p++) (17.1k) | Dragon dagger(p++) (17.1k) | Dragon dagger(p++) (17.1k) | Dragon dagger(p++) (17.1k) | Dragon dagger(p++) (17.1k) |
| **gp at risk** | **592k** | **592k** (the sketch's own figure: 71.6k) | **96.4k** | **57.1k** | **50.1k** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.717, 0 empty | 0.700, 0 empty | 0.565, 0 empty | 0.500, 0 empty | 0.557, 0 empty |

- B budget 100k: shield: Dragon defender -> Unholy book; cape: Fire cape -> Ardougne cloak 2; hands: Barrows gloves -> Combat bracelet(1).
- R limit 25k: shield: Dragon defender kept (+6 strength bonus over Unholy book); hands: Barrows gloves kept (+6 strength bonus over Combat bracelet(1)).
- wiki inventory "Melee": priced contents 43.8M; gear in it: Voidwaker 43.7M; single items over the limit: Voidwaker 43.7M; without a price: Looting bag.

#### Chaos Fanatic — mid bank — Ranged (the default variant), 3 items kept

Normal picks: total value 2.47M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | Magic shortbow (i) (750, what the killer gets) | **Magic shortbow (i)** (750, what the killer gets) | Magic shortbow (i) (750, what the killer gets) | Magic shortbow (i) (750, what the killer gets) | Magic shortbow (i) (750, what the killer gets) |
| shield | — | — | — | — | — |
| head | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) |
| cape | Ava's accumulator (7.0k at Perdu) | — | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) |
| neck | Amulet of glory(1) (10.2k) | — | Amulet of glory(1) (10.2k) | Amulet of glory(1) (10.2k) | Amulet of glory(1) (10.2k) |
| ammo | Amethyst arrow (136) | Amethyst arrow (136) | Amethyst arrow (136) | Amethyst arrow (136) | Amethyst arrow (136) |
| body | Black d'hide body (7.4k) | — | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) |
| legs | Black d'hide chaps (2.7k) | — | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) |
| hands | **Barrows gloves** (130k to buy again) | — | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) |
| feet | Snakeskin boots (235) | — | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) |
| ring | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) |
| carried | — | — | — | — | — |
| **gp at risk** | **28.2k** | **0** (the sketch's own figure: 0) | **28.2k** | **28.2k** | **28.2k** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.558, 0 empty | 0.153, 6 empty | 0.558, 0 empty | 0.558, 0 empty | 0.558, 0 empty |

- S sketch: cape: Ava's accumulator is worth more than a protected pick; replaced by nothing; neck: Amulet of glory(1) is worth more than a protected pick; replaced by nothing; body: Black d'hide body is worth more than a protected pick; replaced by nothing; legs: Black d'hide chaps is worth more than a protected pick; replaced by nothing; hands: Barrows gloves is worth more than a protected pick; replaced by nothing; feet: Snakeskin boots is worth more than a protected pick; replaced by nothing.
- R limit 25k: ring: Archers ring kept (+4 ranged attack over Explorer's ring 2); head: Helm of Neitiznot kept (+3 ranged attack over Proselyte sallet); hands: Barrows gloves kept (+1 ranged attack over Black d'hide vambraces).
- wiki inventory "Equipment": priced contents 43.2k; gear in it: none; single items over the limit: none; without a price: Royal seed pod, Looting bag.

#### Crazy Archaeologist — mid bank — Magic (the default variant), 3 items kept

Normal picks: total value 4.17M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) |
| shield | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) |
| head | Ahrim's hood (315k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) |
| cape | Saradomin cape (23.0k at Perdu) | Saradomin cape (23.0k at Perdu) | Saradomin cape (23.0k at Perdu) | Saradomin cape (23.0k at Perdu) | Saradomin cape (23.0k at Perdu) |
| neck | Occult necklace (376k) | **Occult necklace** (376k) | Amulet of glory(1) (10.2k) | Amulet of glory(1) (10.2k) | **Occult necklace** (376k) |
| ammo | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) |
| body | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) |
| legs | **Ahrim's robeskirt** (1.17M) | Black d'hide chaps (2.7k) | **Ahrim's robeskirt** (1.17M) | **Ahrim's robeskirt** (1.17M) | Black d'hide chaps (2.7k) |
| hands | Barrows gloves (130k to buy again) | Barrows gloves (130k to buy again) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) |
| feet | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) |
| ring | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) |
| carried | — | — | — | — | — |
| **gp at risk** | **861k** | **179k** (the sketch's own figure: 13.5k) | **68.3k** | **68.3k** | **60.8k** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.508, 0 empty | 0.508, 0 empty | 0.429, 0 empty | 0.429, 0 empty | 0.463, 0 empty |

- B budget 100k: neck: Occult necklace -> Amulet of glory(1); head: Ahrim's hood -> Helm of Neitiznot; hands: Barrows gloves -> Combat bracelet(1); head: Helm of Neitiznot -> Proselyte sallet.
- R limit 25k: neck: Occult necklace kept (+5 magic damage over Amulet of glory(1)); body: Ahrim's robetop kept (+1 magic damage over Black d'hide body).
- wiki inventory "Equipment": priced contents 39.6k; gear in it: none; single items over the limit: none; without a price: Looting bag, Royal seed pod.

#### King Black Dragon — mid bank — Crossbow & shield (the default variant), 3 items kept

Normal picks: total value 5.32M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | Rune crossbow (9.3k) | Rune crossbow (9.3k) | Rune crossbow (9.3k) | Rune crossbow (9.3k) | Rune crossbow (9.3k) |
| shield | Anti-dragon shield (129) | Anti-dragon shield (129) | Anti-dragon shield (129) | Anti-dragon shield (129) | Anti-dragon shield (129) |
| head | Helm of Neitiznot (44.8k) | **Helm of Neitiznot** (44.8k) | Helm of Neitiznot (44.8k) | Proselyte sallet (5.5k) | **Helm of Neitiznot** (44.8k) |
| cape | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) |
| neck | **Amulet of fury** (2.85M) | — | **Amulet of fury** (2.85M) | **Amulet of fury** (2.85M) | Amulet of glory(1) (10.2k) |
| ammo | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) |
| body | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) |
| legs | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) |
| hands | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) |
| feet | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) |
| ring | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) |
| carried | — | — | — | — | — |
| **gp at risk** | **71.6k** | **26.8k** (the sketch's own figure: 10.4k) | **71.6k** | **32.3k** | **37.0k** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.477, 0 empty | 0.427, 1 empty | 0.477, 0 empty | 0.477, 0 empty | 0.431, 0 empty |

- S sketch: neck: Amulet of fury is worth more than a protected pick; replaced by nothing.
- R limit 25k: ring: Archers ring kept (+4 ranged attack over Explorer's ring 2); head: Helm of Neitiznot kept (+3 ranged attack over Proselyte sallet); hands: Barrows gloves kept (+1 ranged attack over Black d'hide vambraces).
- S sketch: meant to be kept and not kept by the game's order: Rune crossbow.
- S sketch: the cheapest kept item is worth less than 1.25 times the dearest item at risk.
- wiki inventory "Crossbow & shield": priced contents 79.0k; gear in it: Burning amulet(5) 2.3k; single items over the limit: none; without a price: none.

#### Scorpia — mid bank — Magic (the default variant), 3 items kept

Normal picks: total value 4.14M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) | **Trident of the Seas (full)** (878k) |
| shield | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) |
| head | Ahrim's hood (315k) | Proselyte sallet (5.5k) | Helm of Neitiznot (44.8k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) |
| cape | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) |
| neck | Occult necklace (376k) | **Occult necklace** (376k) | Amulet of glory(1) (10.2k) | Amulet of glory(1) (10.2k) | **Occult necklace** (376k) |
| ammo | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) |
| body | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) | **Ahrim's robetop** (1.25M) |
| legs | **Ahrim's robeskirt** (1.17M) | Black d'hide chaps (2.7k) | **Ahrim's robeskirt** (1.17M) | **Ahrim's robeskirt** (1.17M) | Black d'hide chaps (2.7k) |
| hands | Barrows gloves (130k to buy again) | Barrows gloves (130k to buy again) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) |
| feet | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) | Mystic boots (5.3k) |
| ring | Ring of recoil (796) | Ring of recoil (796) | Ring of recoil (796) | Ring of recoil (796) | Ring of recoil (796) |
| carried | — | — | — | — | — |
| **gp at risk** | **839k** | **157k** (the sketch's own figure: 14.3k) | **85.4k** | **46.1k** | **38.6k** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.467, 0 empty | 0.467, 0 empty | 0.400, 0 empty | 0.400, 0 empty | 0.433, 0 empty |

- B budget 100k: neck: Occult necklace -> Amulet of glory(1); head: Ahrim's hood -> Helm of Neitiznot; hands: Barrows gloves -> Combat bracelet(1).
- R limit 25k: neck: Occult necklace kept (+5 magic damage over Amulet of glory(1)); body: Ahrim's robetop kept (+1 magic damage over Black d'hide body).
- wiki inventory "Inventory": priced contents 88.7M; gear in it: Black d'hide body 7.4k, Black d'hide chaps 2.7k, Wilderness sword 4 200; single items over the limit: Saturated heart 88.5M; without a price: Looting bag.

#### Spindel — mid bank — Ranged (the default variant), 3 items kept

Normal picks: total value 2.49M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | Rune crossbow (9.3k) | Rune crossbow (9.3k) | Rune crossbow (9.3k) | Rune crossbow (9.3k) | Rune crossbow (9.3k) |
| shield | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) |
| head | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) |
| cape | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) |
| neck | Amulet of glory(1) (10.2k) | — | Amulet of glory(1) (10.2k) | Amulet of glory(1) (10.2k) | Amulet of glory(1) (10.2k) |
| ammo | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) |
| body | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) |
| legs | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) |
| hands | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) |
| feet | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) |
| ring | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) | **Archers ring** (2.26M) |
| carried | — | — | — | — | — |
| **gp at risk** | **48.8k** | **38.7k** (the sketch's own figure: 10.3k) | **48.8k** | **48.8k** | **48.8k** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.428, 0 empty | 0.378, 1 empty | 0.428, 0 empty | 0.428, 0 empty | 0.428, 0 empty |

- S sketch: neck: Amulet of glory(1) is worth more than a protected pick; replaced by nothing.
- R limit 25k: ring: Archers ring kept (+4 ranged attack over Explorer's ring 2); head: Helm of Neitiznot kept (+3 ranged attack over Proselyte sallet); hands: Barrows gloves kept (+1 ranged attack over Black d'hide vambraces).
- S sketch: meant to be kept and not kept by the game's order: Rune crossbow.
- S sketch: the cheapest kept item is worth less than 1.25 times the dearest item at risk.
- wiki inventory "Ranged": priced contents 155k; gear in it: none; single items over the limit: none; without a price: Royal seed pod, Looting bag.

#### Venenatis — mid bank — Ranged (the default variant), 3 items kept

Normal picks: total value 224k (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | Rune crossbow (9.3k) | **Rune crossbow** (9.3k) | Rune crossbow (9.3k) | Rune crossbow (9.3k) | Rune crossbow (9.3k) |
| shield | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) |
| head | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) | **Helm of Neitiznot** (44.8k) |
| cape | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) | Ava's accumulator (7.0k at Perdu) |
| neck | **Amulet of glory(1)** (10.2k) | — | **Amulet of glory(1)** (10.2k) | **Amulet of glory(1)** (10.2k) | **Amulet of glory(1)** (10.2k) |
| ammo | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) | Diamond bolts (e) (127) |
| body | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) |
| legs | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) |
| hands | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) | **Barrows gloves** (130k to buy again) |
| feet | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) | Snakeskin boots (235) |
| ring | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) | Explorer's ring 2 (200 at Perdu) |
| carried | — | — | — | — | — |
| **gp at risk** | **38.9k** | **29.5k** (the sketch's own figure: 2.9k) | **38.9k** | **38.9k** | **38.9k** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.446, 0 empty | 0.413, 1 empty | 0.446, 0 empty | 0.446, 0 empty | 0.446, 0 empty |

- S sketch: neck: Amulet of glory(1) is worth more than a protected pick; replaced by nothing.
- R limit 25k: head: Helm of Neitiznot kept (+3 ranged attack over Proselyte sallet); hands: Barrows gloves kept (+1 ranged attack over Black d'hide vambraces).
- B budget 100k: the cheapest kept item is worth less than 1.25 times the dearest item at risk.
- wiki inventory "Ranged": priced contents 14.7M; gear in it: Dinh's bulwark 14.6M; single items over the limit: Dinh's bulwark 14.6M; without a price: Royal seed pod, Looting bag.

#### Vet'ion — mid bank — Melee (the default variant), 3 items kept

Normal picks: total value 5.31M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) | **Abyssal whip** (786k) |
| shield | Dragon defender (240k to repair) | Dragon defender (240k to repair) | Unholy book (12.0k at Perdu) | Unholy book (12.0k at Perdu) | **Dragon defender** (240k to repair) |
| head | Helm of Neitiznot (44.8k) | Helm of Neitiznot (44.8k) | Helm of Neitiznot (44.8k) | Proselyte sallet (5.5k) | Proselyte sallet (5.5k) |
| cape | Fire cape (150k to repair) | Fire cape (150k to repair) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) | Ardougne cloak 2 (200 at Perdu) |
| neck | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) |
| ammo | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) | Holy blessing (3.2k) |
| body | Fighter torso (GONE) | Fighter torso (GONE) | Black d'hide body (7.4k) | Black d'hide body (7.4k) | Black d'hide body (7.4k) |
| legs | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) | Black d'hide chaps (2.7k) |
| hands | Barrows gloves (130k to buy again) | Barrows gloves (130k to buy again) | Combat bracelet(1) (12.0k) | Combat bracelet(1) (12.0k) | **Barrows gloves** (130k to buy again) |
| feet | **Dragon boots** (196k) | **Dragon boots** (196k) | **Dragon boots** (196k) | **Dragon boots** (196k) | Rune boots (6.8k) |
| ring | **Berserker ring** (3.76M) | **Berserker ring** (3.76M) | **Berserker ring** (3.76M) | **Berserker ring** (3.76M) | Explorer's ring 2 (200 at Perdu) |
| carried | — | — | — | — | — |
| **gp at risk** | **568k** | **568k** (the sketch's own figure: 47.5k) | **79.1k** | **39.8k** | **22.8k** |
| gone for good | Fighter torso | Fighter torso | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.661, 0 empty | 0.661, 0 empty | 0.516, 0 empty | 0.436, 0 empty | 0.520, 0 empty |

- B budget 100k: shield: Dragon defender -> Unholy book; cape: Fire cape -> Ardougne cloak 2; hands: Barrows gloves -> Combat bracelet(1).
- R limit 25k: shield: Dragon defender kept (+6 strength bonus over Unholy book); hands: Barrows gloves kept (+6 strength bonus over Combat bracelet(1)).
- wiki inventory "Inventory": priced contents 60.5k; gear in it: none; single items over the limit: none; without a price: Looting bag, Royal seed pod.

#### Artio — late bank — Magic (the default variant), 3 items kept

Normal picks: total value 1.04B (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Tumeken's shadow** (782.0M) | **Tumeken's shadow** (782.0M) | **Tumeken's shadow** (782.0M) | **Tumeken's shadow** (782.0M) | **Tumeken's shadow** (782.0M) |
| shield | — | — | — | — | — |
| head | Ancestral hat (41.6M) | — | — | — | — |
| cape | Imbued Saradomin cape (96.0k to repair) | Imbued Saradomin cape (96.0k to repair) | Imbued Saradomin cape (96.0k to repair) | — | — |
| neck | Occult necklace (376k) | Occult necklace (376k) | — | — | **Occult necklace** (376k) |
| ammo | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) |
| body | **Ancestral robe top** (95.2M) | — | **Ancestral robe top** (95.2M) | **Ancestral robe top** (95.2M) | — |
| legs | **Ancestral robe bottom** (78.1M) | — | **Ancestral robe bottom** (78.1M) | **Ancestral robe bottom** (78.1M) | — |
| hands | Tormented bracelet (19.2M) | **Tormented bracelet** (19.2M) | — | — | **Tormented bracelet** (19.2M) |
| feet | Eternal boots (4.44M) | Eternal boots (4.44M) | — | — | — |
| ring | Magus ring (20.9M) | **Magus ring** (20.9M) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **86.6M** | **4.91M** (the sketch's own figure: 4.81M) | **96.0k** | **0** | **0** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.657, 0 empty | 0.470, 3 empty | 0.482, 5 empty | 0.391, 6 empty | 0.373, 6 empty |

- S sketch: head: Ancestral hat is worth more than a protected pick; replaced by nothing; body: Ancestral robe top is worth more than a protected pick; replaced by nothing; legs: Ancestral robe bottom is worth more than a protected pick; replaced by nothing.
- B budget 100k: head: Ancestral hat -> empty; ring: Magus ring -> Ring of suffering (ri); hands: Tormented bracelet -> empty; ring: Ring of suffering (ri) -> empty; feet: Eternal boots -> empty; neck: Occult necklace -> empty.
- R limit 25k: neck: Occult necklace kept (+5 magic damage over an empty slot); hands: Tormented bracelet kept (+5 magic damage over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: the wiki lists nothing at or under the limit; cape: the wiki lists nothing at or under the limit; body: the wiki lists nothing at or under the limit; legs: the wiki lists nothing at or under the limit; feet: Mystic boots 5.3k, Splitbark boots 7.3k; ring: the wiki lists nothing at or under the limit.
- wiki inventory "Magic": priced contents 61.1k; gear in it: Black d'hide body 7.4k, Black d'hide chaps 2.7k, Phoenix necklace 2.2k; single items over the limit: none; without a price: Royal seed pod, Looting bag.

#### Callisto — late bank — Ranged (the default variant), 3 items kept

Normal picks: total value 287.3M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: crystal. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Bow of Faerdhinen** (101.6M) | **Bow of Faerdhinen** (101.6M) | **Bow of Faerdhinen** (101.6M) | **Bow of Faerdhinen** (101.6M) | **Bow of Faerdhinen** (101.6M) |
| shield | — | — | — | — | — |
| head | Crystal helm (5.30M, what the killer gets) | Masori mask (f) (17.7M) | — | — | — |
| cape | Ava's assembler (240k to repair) | Ava's assembler (240k to repair) | Imbued Saradomin cape (96.0k to repair) | — | — |
| neck | Necklace of anguish (19.2M) | Necklace of anguish (19.2M) | — | — | **Necklace of anguish** (19.2M) |
| ammo | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) |
| body | Crystal body (5.30M, what the killer gets) | — | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) |
| legs | Crystal legs (5.30M, what the killer gets) | — | — | — | — |
| hands | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | — |
| feet | Pegasian boots (39.3M) | Eternal boots (4.44M) | — | — | — |
| ring | **Venator ring** (43.1M) | **Venator ring** (43.1M) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **74.6M** | **41.5M** (the sketch's own figure: 41.3M) | **96.0k** | **0** | **0** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.657, 0 empty | 0.443, 2 empty | 0.364, 5 empty | 0.359, 6 empty | 0.427, 6 empty |

- S sketch: body: Masori body (f) is worth more than a protected pick; replaced by nothing; legs: Masori chaps (f) is worth more than a protected pick; replaced by nothing.
- B budget 100k: ring: Venator ring -> Ring of suffering (ri); feet: Pegasian boots -> Eternal boots; neck: Necklace of anguish -> Occult necklace; ring: Ring of suffering (ri) -> empty; head: Masori mask (f) -> empty; feet: Eternal boots -> empty; neck: Occult necklace -> empty; cape: Ava's assembler -> Imbued Saradomin cape.
- R limit 25k: neck: Necklace of anguish kept (+5 ranged strength over an empty slot); body: Masori body (f) kept (+4 ranged strength over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: the wiki lists nothing at or under the limit; cape: the wiki lists nothing at or under the limit; legs: Black d'hide chaps 2.7k, Red d'hide chaps 2.4k; hands: Black d'hide vambraces 2.3k, Red d'hide vambraces 1.6k; feet: Mixed hide boots 16.7k, Snakeskin boots 235; ring: the wiki lists nothing at or under the limit.
- wiki inventory "Ranged": priced contents 55.9k; gear in it: Phoenix necklace 2.2k, Wilderness sword 4 200; single items over the limit: none; without a price: Royal seed pod, Looting bag.

#### Calvar'ion — late bank — Melee (the default variant), 3 items kept

Normal picks: total value 1.85B (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Scythe of Vitur** (1.22B) | **Scythe of Vitur** (1.22B) | **Scythe of Vitur** (1.22B) | **Scythe of Vitur** (1.22B) | **Scythe of Vitur** (1.22B) |
| shield | — | — | — | — | — |
| head | **Torva full helm** (210.0M) | **Torva full helm** (210.0M) | **Torva full helm** (210.0M) | **Torva full helm** (210.0M) | **Torva full helm** (210.0M) |
| cape | Infernal cape (GONE) | Infernal cape (GONE) | Imbued Saradomin cape (96.0k to repair) | — | — |
| neck | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) |
| ammo | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) |
| body | **Torva platebody** (176.1M) | **Torva platebody** (176.1M) | **Torva platebody** (176.1M) | **Torva platebody** (176.1M) | — |
| legs | Torva platelegs (111.9M) | Masori chaps (f) (54.6M) | — | — | — |
| hands | Ferocious gloves (no price, value 100k) | Ferocious gloves (no price, value 100k) | — | — | — |
| feet | Primordial boots (20.0M) | Eternal boots (4.44M) | — | — | — |
| ring | Ultor ring (111.3M) | Ultor ring (111.3M) | — | — | **Ultor ring** (111.3M) |
| carried | — | — | — | — | — |
| **gp at risk** | **243.2M** | **170.3M** (the sketch's own figure: 170.3M) | **96.0k** | **0** | **0** |
| gone for good | Infernal cape | Infernal cape | — | — | — |
| not counted | Ferocious gloves | Ferocious gloves | — | — | — |
| coverage | 0.331, 0 empty | 0.331, 0 empty | 0.164, 4 empty | 0.159, 5 empty | 0.223, 5 empty |

- B budget 100k: legs: Torva platelegs -> Masori chaps (f); ring: Ultor ring -> Ring of suffering (ri); legs: Masori chaps (f) -> empty; feet: Primordial boots -> Eternal boots; ring: Ring of suffering (ri) -> empty; feet: Eternal boots -> empty; hands: Ferocious gloves -> empty.
- R limit 25k: ring: Ultor ring kept (+12 strength bonus over an empty slot); head: Torva full helm kept (+8 strength bonus over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: cape: Mixed hide cape 20.2k; body: Black d'hide body 7.4k, Mixed hide top 16.4k, Proselyte hauberk 7.0k; legs: Black d'hide chaps 2.7k, Proselyte cuisse 5.8k, Proselyte tasset 5.8k; hands: Combat bracelet 12.0k; feet: Rune boots 6.8k, Mixed hide boots 16.7k, Climbing boots 617.
- the variant has no wiki inventory of its own.

#### Chaos Elemental — late bank — Ranged (the default variant), 3 items kept

Normal picks: total value 1.65B (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) |
| shield | — | — | — | — | — |
| head | Masori mask (f) (17.7M) | Masori mask (f) (17.7M) | — | — | — |
| cape | Ava's assembler (240k to repair) | Ava's assembler (240k to repair) | Imbued Saradomin cape (96.0k to repair) | — | — |
| neck | Necklace of anguish (19.2M) | Necklace of anguish (19.2M) | — | — | **Necklace of anguish** (19.2M) |
| ammo | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) |
| body | **Masori body (f)** (76.5M) | — | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) |
| legs | Masori chaps (f) (54.6M) | — | — | — | — |
| hands | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | — |
| feet | Pegasian boots (39.3M) | **Pegasian boots** (39.3M) | — | — | — |
| ring | Ring of suffering (ri) (19.2M, what the killer gets) | Ring of suffering (ri) (19.2M, what the killer gets) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **150.1M** | **56.3M** (the sketch's own figure: 36.8M) | **96.0k** | **0** | **0** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.567, 0 empty | 0.472, 2 empty | 0.345, 5 empty | 0.341, 6 empty | 0.409, 6 empty |

- S sketch: body: Masori body (f) is worth more than a protected pick; replaced by nothing; legs: Masori chaps (f) is worth more than a protected pick; replaced by nothing.
- B budget 100k: feet: Pegasian boots -> Eternal boots; neck: Necklace of anguish -> Occult necklace; ring: Ring of suffering (ri) -> empty; head: Masori mask (f) -> empty; feet: Eternal boots -> empty; neck: Occult necklace -> empty; cape: Ava's assembler -> Imbued Saradomin cape.
- R limit 25k: neck: Necklace of anguish kept (+5 ranged strength over an empty slot); body: Masori body (f) kept (+4 ranged strength over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: Snakeskin bandana 87; cape: the wiki lists nothing at or under the limit; legs: Black d'hide chaps 2.7k; hands: Black d'hide vambraces 2.3k; feet: Mixed hide boots 16.7k, Snakeskin boots 235; ring: the wiki lists nothing at or under the limit.
- wiki inventory "Ranged": priced contents 40.5k; gear in it: none; single items over the limit: none; without a price: Looting bag.

#### Chaos Fanatic — late bank — Ranged (the default variant), 3 items kept

Normal picks: total value 1.68B (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) |
| shield | — | — | — | — | — |
| head | Masori mask (f) (17.7M) | Masori mask (f) (17.7M) | — | — | — |
| cape | Ava's assembler (240k to repair) | Ava's assembler (240k to repair) | Imbued Saradomin cape (96.0k to repair) | — | — |
| neck | Necklace of anguish (19.2M) | Necklace of anguish (19.2M) | — | — | **Necklace of anguish** (19.2M) |
| ammo | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) |
| body | **Masori body (f)** (76.5M) | — | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) |
| legs | Masori chaps (f) (54.6M) | — | — | — | — |
| hands | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | — |
| feet | Pegasian boots (39.3M) | Eternal boots (4.44M) | — | — | — |
| ring | Venator ring (43.1M) | **Venator ring** (43.1M) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **174.0M** | **41.5M** (the sketch's own figure: 41.3M) | **96.0k** | **0** | **0** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.616, 0 empty | 0.434, 2 empty | 0.355, 5 empty | 0.350, 6 empty | 0.418, 6 empty |

- S sketch: body: Masori body (f) is worth more than a protected pick; replaced by nothing; legs: Masori chaps (f) is worth more than a protected pick; replaced by nothing.
- B budget 100k: ring: Venator ring -> Ring of suffering (ri); feet: Pegasian boots -> Eternal boots; neck: Necklace of anguish -> Occult necklace; ring: Ring of suffering (ri) -> empty; head: Masori mask (f) -> empty; feet: Eternal boots -> empty; neck: Occult necklace -> empty; cape: Ava's assembler -> Imbued Saradomin cape.
- R limit 25k: neck: Necklace of anguish kept (+5 ranged strength over an empty slot); body: Masori body (f) kept (+4 ranged strength over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: Snakeskin bandana 87; cape: Mixed hide cape 20.2k; legs: Black d'hide chaps 2.7k; hands: Black d'hide vambraces 2.3k; feet: Mixed hide boots 16.7k, Snakeskin boots 235; ring: the wiki lists nothing at or under the limit.
- wiki inventory "Equipment": priced contents 43.2k; gear in it: none; single items over the limit: none; without a price: Royal seed pod, Looting bag.

#### Crazy Archaeologist — late bank — Magic (the default variant), 3 items kept

Normal picks: total value 277.6M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | Sanguinesti staff (17.6M) | **Sanguinesti staff** (17.6M) | Sanguinesti staff (17.6M) | **Sanguinesti staff** (17.6M) | **Sanguinesti staff** (17.6M) |
| shield | Elidinis' ward (f) (no price, value 5.75M) | **Elidinis' ward (f)** (no price, value 5.75M) | Book of the Dead (9.5k at Perdu) | Book of the Dead (9.5k at Perdu) | Book of the Dead (9.5k at Perdu) |
| head | **Ancestral hat** (41.6M) | — | **Ancestral hat** (41.6M) | — | — |
| cape | Imbued Saradomin cape (96.0k to repair) | Imbued Saradomin cape (96.0k to repair) | — | — | — |
| neck | Occult necklace (376k) | Occult necklace (376k) | — | — | **Occult necklace** (376k) |
| ammo | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) |
| body | **Ancestral robe top** (95.2M) | — | **Ancestral robe top** (95.2M) | **Ancestral robe top** (95.2M) | — |
| legs | **Ancestral robe bottom** (78.1M) | — | **Ancestral robe bottom** (78.1M) | **Ancestral robe bottom** (78.1M) | — |
| hands | Tormented bracelet (19.2M) | — | — | — | **Tormented bracelet** (19.2M) |
| feet | Eternal boots (4.44M) | Eternal boots (4.44M) | — | — | — |
| ring | Magus ring (20.9M) | **Magus ring** (20.9M) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **62.6M** | **4.91M** (the sketch's own figure: 376k) | **17.6M** | **9.5k** | **9.5k** |
| gone for good | — | — | — | — | — |
| not counted | Elidinis' ward (f) | — | — | — | — |
| coverage | 0.565, 0 empty | 0.485, 4 empty | 0.246, 5 empty | 0.242, 6 empty | 0.383, 6 empty |

- S sketch: head: Ancestral hat is worth more than a protected pick; replaced by nothing; body: Ancestral robe top is worth more than a protected pick; replaced by nothing; legs: Ancestral robe bottom is worth more than a protected pick; replaced by nothing; hands: Tormented bracelet is worth more than a protected pick; replaced by nothing.
- B budget 100k: ring: Magus ring -> Ring of suffering (ri); hands: Tormented bracelet -> empty; ring: Ring of suffering (ri) -> empty; shield: Elidinis' ward (f) -> Book of the Dead; feet: Eternal boots -> empty; neck: Occult necklace -> empty; cape: Imbued Saradomin cape -> empty.
- R limit 25k: neck: Occult necklace kept (+5 magic damage over an empty slot); hands: Tormented bracelet kept (+5 magic damage over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: Mystic hat 9.0k, Fremennik hat 2.9k, Xerician hat 4.3k; cape: the wiki lists nothing at or under the limit; body: Xerician top 7.9k, Zamorak monk top 425, Monk's robe top 582; legs: Xerician robe 6.8k, Zamorak monk bottom 2.6k, Monk's robe 154; feet: Mystic boots 5.3k, Splitbark boots 7.3k; ring: the wiki lists nothing at or under the limit.
- wiki inventory "Equipment": priced contents 39.6k; gear in it: none; single items over the limit: none; without a price: Looting bag, Royal seed pod.

#### King Black Dragon — late bank — Crossbow & shield (the default variant), 3 items kept

Normal picks: total value 360.8M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | Dragon hunter crossbow (30.6M) | **Dragon hunter crossbow** (30.6M) | Dragon hunter crossbow (30.6M) | **Dragon hunter crossbow** (30.6M) | **Dragon hunter crossbow** (30.6M) |
| shield | Dragonfire ward (11.7M) | Dragonfire ward (11.7M) | Book of the Dead (9.5k at Perdu) | Book of the Dead (9.5k at Perdu) | **Dragonfire ward** (11.7M) |
| head | Masori mask (f) (17.7M) | Masori mask (f) (17.7M) | — | — | — |
| cape | Ava's assembler (240k to repair) | Ava's assembler (240k to repair) | — | — | — |
| neck | Necklace of anguish (19.2M) | Necklace of anguish (19.2M) | — | — | **Necklace of anguish** (19.2M) |
| ammo | Diamond dragon bolts (e) (2.7k) | Diamond dragon bolts (e) (2.7k) | Diamond dragon bolts (e) (2.7k) | Diamond dragon bolts (e) (2.7k) | Diamond dragon bolts (e) (2.7k) |
| body | **Masori body (f)** (76.5M) | — | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) | — |
| legs | **Masori chaps (f)** (54.6M) | — | **Masori chaps (f)** (54.6M) | — | — |
| hands | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | — |
| feet | Pegasian boots (39.3M) | Eternal boots (4.44M) | — | — | — |
| ring | Venator ring (43.1M) | **Venator ring** (43.1M) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **161.8M** | **53.2M** (the sketch's own figure: 53.0M) | **30.6M** | **9.5k** | **0** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.690, 0 empty | 0.523, 2 empty | 0.467, 5 empty | 0.383, 6 empty | 0.442, 7 empty |

- S sketch: body: Masori body (f) is worth more than a protected pick; replaced by nothing; legs: Masori chaps (f) is worth more than a protected pick; replaced by nothing.
- B budget 100k: ring: Venator ring -> Ring of suffering (ri); feet: Pegasian boots -> Eternal boots; neck: Necklace of anguish -> Occult necklace; ring: Ring of suffering (ri) -> empty; head: Masori mask (f) -> empty; shield: Dragonfire ward -> Elidinis' ward (f); shield: Elidinis' ward (f) -> Book of the Dead; feet: Eternal boots -> empty; neck: Occult necklace -> empty; cape: Ava's assembler -> Imbued Saradomin cape; cape: Imbued Saradomin cape -> empty.
- R limit 25k: shield: Dragonfire ward kept (+8 ranged strength over Book of the Dead); neck: Necklace of anguish kept (+5 ranged strength over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: the wiki lists nothing at or under the limit; cape: the wiki lists nothing at or under the limit; body: Black d'hide body 7.4k, Red d'hide body 5.7k; legs: Black d'hide chaps 2.7k, Red d'hide chaps 2.4k; hands: Black d'hide vambraces 2.3k, Red d'hide vambraces 1.6k; feet: Mixed hide boots 16.7k; ring: the wiki lists nothing at or under the limit.
- wiki inventory "Crossbow & shield": priced contents 79.0k; gear in it: Burning amulet(5) 2.3k; single items over the limit: none; without a price: none.

#### Scorpia — late bank — Magic (the default variant), 3 items kept

Normal picks: total value 277.6M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | Sanguinesti staff (17.6M) | **Sanguinesti staff** (17.6M) | Sanguinesti staff (17.6M) | **Sanguinesti staff** (17.6M) | **Sanguinesti staff** (17.6M) |
| shield | Elidinis' ward (f) (no price, value 5.75M) | **Elidinis' ward (f)** (no price, value 5.75M) | Book of the Dead (9.5k at Perdu) | Book of the Dead (9.5k at Perdu) | Book of the Dead (9.5k at Perdu) |
| head | **Ancestral hat** (41.6M) | — | **Ancestral hat** (41.6M) | — | — |
| cape | Imbued Saradomin cape (96.0k to repair) | Imbued Saradomin cape (96.0k to repair) | — | — | — |
| neck | Occult necklace (376k) | Occult necklace (376k) | — | — | **Occult necklace** (376k) |
| ammo | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) |
| body | **Ancestral robe top** (95.2M) | — | **Ancestral robe top** (95.2M) | **Ancestral robe top** (95.2M) | — |
| legs | **Ancestral robe bottom** (78.1M) | — | **Ancestral robe bottom** (78.1M) | **Ancestral robe bottom** (78.1M) | — |
| hands | Tormented bracelet (19.2M) | — | — | — | **Tormented bracelet** (19.2M) |
| feet | Eternal boots (4.44M) | Eternal boots (4.44M) | — | — | — |
| ring | Magus ring (20.9M) | **Magus ring** (20.9M) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **62.6M** | **4.91M** (the sketch's own figure: 376k) | **17.6M** | **9.5k** | **9.5k** |
| gone for good | — | — | — | — | — |
| not counted | Elidinis' ward (f) | — | — | — | — |
| coverage | 0.527, 0 empty | 0.448, 4 empty | 0.208, 5 empty | 0.204, 6 empty | 0.346, 6 empty |

- S sketch: head: Ancestral hat is worth more than a protected pick; replaced by nothing; body: Ancestral robe top is worth more than a protected pick; replaced by nothing; legs: Ancestral robe bottom is worth more than a protected pick; replaced by nothing; hands: Tormented bracelet is worth more than a protected pick; replaced by nothing.
- B budget 100k: ring: Magus ring -> Ring of suffering (ri); hands: Tormented bracelet -> empty; ring: Ring of suffering (ri) -> empty; shield: Elidinis' ward (f) -> Book of the Dead; feet: Eternal boots -> empty; neck: Occult necklace -> empty; cape: Imbued Saradomin cape -> empty.
- R limit 25k: neck: Occult necklace kept (+5 magic damage over an empty slot); hands: Tormented bracelet kept (+5 magic damage over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: Mystic hat 9.0k; cape: the wiki lists nothing at or under the limit; body: Monk's robe top 582, Zamorak monk top 425, Xerician top 7.9k; legs: Monk's robe 154, Zamorak monk bottom 2.6k, Xerician robe 6.8k; feet: Mystic boots 5.3k, Splitbark boots 7.3k; ring: Ring of recoil 796.
- wiki inventory "Inventory": priced contents 88.7M; gear in it: Black d'hide body 7.4k, Black d'hide chaps 2.7k, Wilderness sword 4 200; single items over the limit: Saturated heart 88.5M; without a price: Looting bag.

#### Spindel — late bank — Ranged (the default variant), 3 items kept

Normal picks: total value 287.3M (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: crystal. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Bow of Faerdhinen** (101.6M) | **Bow of Faerdhinen** (101.6M) | **Bow of Faerdhinen** (101.6M) | **Bow of Faerdhinen** (101.6M) | **Bow of Faerdhinen** (101.6M) |
| shield | — | — | — | — | — |
| head | Crystal helm (5.30M, what the killer gets) | Masori mask (f) (17.7M) | — | — | — |
| cape | Ava's assembler (240k to repair) | Ava's assembler (240k to repair) | Imbued Saradomin cape (96.0k to repair) | — | — |
| neck | Necklace of anguish (19.2M) | Necklace of anguish (19.2M) | — | — | **Necklace of anguish** (19.2M) |
| ammo | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) |
| body | Crystal body (5.30M, what the killer gets) | — | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) |
| legs | Crystal legs (5.30M, what the killer gets) | — | — | — | — |
| hands | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | — |
| feet | Pegasian boots (39.3M) | Eternal boots (4.44M) | — | — | — |
| ring | **Venator ring** (43.1M) | **Venator ring** (43.1M) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **74.6M** | **41.5M** (the sketch's own figure: 41.3M) | **96.0k** | **0** | **0** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.639, 0 empty | 0.425, 2 empty | 0.364, 5 empty | 0.359, 6 empty | 0.427, 6 empty |

- S sketch: body: Masori body (f) is worth more than a protected pick; replaced by nothing; legs: Masori chaps (f) is worth more than a protected pick; replaced by nothing.
- B budget 100k: ring: Venator ring -> Ring of suffering (ri); feet: Pegasian boots -> Eternal boots; neck: Necklace of anguish -> Occult necklace; ring: Ring of suffering (ri) -> empty; head: Masori mask (f) -> empty; feet: Eternal boots -> empty; neck: Occult necklace -> empty; cape: Ava's assembler -> Imbued Saradomin cape.
- R limit 25k: neck: Necklace of anguish kept (+5 ranged strength over an empty slot); body: Masori body (f) kept (+4 ranged strength over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: the wiki lists nothing at or under the limit; cape: the wiki lists nothing at or under the limit; legs: Black d'hide chaps 2.7k; hands: Black d'hide vambraces 2.3k; feet: Mixed hide boots 16.7k, Snakeskin boots 235; ring: the wiki lists nothing at or under the limit.
- wiki inventory "Ranged": priced contents 155k; gear in it: none; single items over the limit: none; without a price: Royal seed pod, Looting bag.

#### Venenatis — late bank — Ranged (the default variant), 3 items kept

Normal picks: total value 1.68B (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) | **Twisted bow** (1.36B) |
| shield | — | — | — | — | — |
| head | Masori mask (f) (17.7M) | Masori mask (f) (17.7M) | — | — | — |
| cape | Ava's assembler (240k to repair) | Ava's assembler (240k to repair) | Imbued Saradomin cape (96.0k to repair) | — | — |
| neck | Necklace of anguish (19.2M) | Necklace of anguish (19.2M) | — | — | **Necklace of anguish** (19.2M) |
| ammo | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) | Dragon arrow (1.9k) |
| body | **Masori body (f)** (76.5M) | — | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) | **Masori body (f)** (76.5M) |
| legs | Masori chaps (f) (54.6M) | — | — | — | — |
| hands | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | **Zaryte vambraces** (68.0M) | — |
| feet | Pegasian boots (39.3M) | Eternal boots (4.44M) | — | — | — |
| ring | Venator ring (43.1M) | **Venator ring** (43.1M) | — | — | — |
| carried | — | — | — | — | — |
| **gp at risk** | **174.0M** | **41.5M** (the sketch's own figure: 41.3M) | **96.0k** | **0** | **0** |
| gone for good | — | — | — | — | — |
| not counted | — | — | — | — | — |
| coverage | 0.377, 0 empty | 0.195, 2 empty | 0.116, 5 empty | 0.111, 6 empty | 0.180, 6 empty |

- S sketch: body: Masori body (f) is worth more than a protected pick; replaced by nothing; legs: Masori chaps (f) is worth more than a protected pick; replaced by nothing.
- B budget 100k: ring: Venator ring -> Ring of suffering (ri); feet: Pegasian boots -> Eternal boots; neck: Necklace of anguish -> Occult necklace; ring: Ring of suffering (ri) -> empty; head: Masori mask (f) -> empty; feet: Eternal boots -> empty; neck: Occult necklace -> empty; cape: Ava's assembler -> Imbued Saradomin cape.
- R limit 25k: neck: Necklace of anguish kept (+5 ranged strength over an empty slot); body: Masori body (f) kept (+4 ranged strength over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: head: the wiki lists nothing at or under the limit; cape: Mixed hide cape 20.2k; legs: Black d'hide chaps 2.7k; hands: Black d'hide vambraces 2.3k; feet: Mixed hide boots 16.7k, Snakeskin boots 235; ring: the wiki lists nothing at or under the limit.
- wiki inventory "Ranged": priced contents 14.7M; gear in it: Dinh's bulwark 14.6M; single items over the limit: Dinh's bulwark 14.6M; without a price: Royal seed pod, Looting bag.

#### Vet'ion — late bank — Melee (the default variant), 3 items kept

Normal picks: total value 1.85B (prices, repair costs and stated replacement costs of everything worn and carried; ammunition left out). Sets worn normally: none. Special-attack weapons carried normally: none.

| Slot | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- |
| weapon | **Scythe of Vitur** (1.22B) | **Scythe of Vitur** (1.22B) | **Scythe of Vitur** (1.22B) | **Scythe of Vitur** (1.22B) | **Scythe of Vitur** (1.22B) |
| shield | — | — | — | — | — |
| head | **Torva full helm** (210.0M) | **Torva full helm** (210.0M) | **Torva full helm** (210.0M) | **Torva full helm** (210.0M) | **Torva full helm** (210.0M) |
| cape | Infernal cape (GONE) | Infernal cape (GONE) | Imbued Saradomin cape (96.0k to repair) | — | — |
| neck | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) | Salve amulet(ei) (0, kept by rule) |
| ammo | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) | Rada's blessing 4 (200 at Perdu) |
| body | **Torva platebody** (176.1M) | **Torva platebody** (176.1M) | **Torva platebody** (176.1M) | **Torva platebody** (176.1M) | — |
| legs | Torva platelegs (111.9M) | Masori chaps (f) (54.6M) | — | — | — |
| hands | Ferocious gloves (no price, value 100k) | Ferocious gloves (no price, value 100k) | — | — | — |
| feet | Primordial boots (20.0M) | Eternal boots (4.44M) | — | — | — |
| ring | Ultor ring (111.3M) | Ultor ring (111.3M) | — | — | **Ultor ring** (111.3M) |
| carried | — | — | — | — | — |
| **gp at risk** | **243.2M** | **170.3M** (the sketch's own figure: 170.3M) | **96.0k** | **0** | **0** |
| gone for good | Infernal cape | Infernal cape | — | — | — |
| not counted | Ferocious gloves | Ferocious gloves | — | — | — |
| coverage | 0.331, 0 empty | 0.331, 0 empty | 0.164, 4 empty | 0.159, 5 empty | 0.223, 5 empty |

- B budget 100k: legs: Torva platelegs -> Masori chaps (f); ring: Ultor ring -> Ring of suffering (ri); legs: Masori chaps (f) -> empty; feet: Primordial boots -> Eternal boots; ring: Ring of suffering (ri) -> empty; feet: Eternal boots -> empty; hands: Ferocious gloves -> empty.
- R limit 25k: ring: Ultor ring kept (+12 strength bonus over an empty slot); head: Torva full helm kept (+8 strength bonus over an empty slot).
- Empty slots under R, and the cheapest items the wiki lists for them at or under the limit: cape: Mixed hide cape 20.2k; body: Black d'hide body 7.4k, Mixed hide top 16.4k, Proselyte hauberk 7.0k; legs: Black d'hide chaps 2.7k, Proselyte cuisse 5.8k, Proselyte tasset 5.8k; hands: Combat bracelet 12.0k; feet: Rune boots 6.8k, Mixed hide boots 16.7k, Climbing boots 617.
- wiki inventory "Inventory": priced contents 60.5k; gear in it: none; single items over the limit: none; without a price: Looting bag, Royal seed pod.

#### Summary, 3 items kept

Each cell: gp at risk (items gone for good; items not counted); coverage; empty slots.

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 3.05M | 23.4k; 0.48; 0 | 0; 0.15; 6 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 |
| Callisto, mid, Magic | 4.96M | 1.65M; 0.65; 0 | 488k + 1 gone; 0.49; 0 | 68.3k; 0.54; 0 | 68.3k; 0.54; 0 | 60.8k; 0.48; 0 |
| Calvar'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.50; 0 | 39.8k; 0.42; 0 | 22.8k; 0.50; 0 |
| Chaos Elemental, mid, Melee | 4.43M | 592k; 0.72; 0 | 592k; 0.70; 0 | 96.4k; 0.57; 0 | 57.1k; 0.50; 0 | 50.1k; 0.56; 0 |
| Chaos Fanatic, mid, Ranged | 2.47M | 28.2k; 0.56; 0 | 0; 0.15; 6 | 28.2k; 0.56; 0 | 28.2k; 0.56; 0 | 28.2k; 0.56; 0 |
| Crazy Archaeologist, mid, Magic | 4.17M | 861k; 0.51; 0 | 179k; 0.51; 0 | 68.3k; 0.43; 0 | 68.3k; 0.43; 0 | 60.8k; 0.46; 0 |
| King Black Dragon, mid, Crossbow & shield | 5.32M | 71.6k; 0.48; 0 | 26.8k; 0.43; 1 | 71.6k; 0.48; 0 | 32.3k; 0.48; 0 | 37.0k; 0.43; 0 |
| Scorpia, mid, Magic | 4.14M | 839k; 0.47; 0 | 157k; 0.47; 0 | 85.4k; 0.40; 0 | 46.1k; 0.40; 0 | 38.6k; 0.43; 0 |
| Spindel, mid, Ranged | 2.49M | 48.8k; 0.43; 0 | 38.7k; 0.38; 1 | 48.8k; 0.43; 0 | 48.8k; 0.43; 0 | 48.8k; 0.43; 0 |
| Venenatis, mid, Ranged | 224k | 38.9k; 0.45; 0 | 29.5k; 0.41; 1 | 38.9k; 0.45; 0 | 38.9k; 0.45; 0 | 38.9k; 0.45; 0 |
| Vet'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.52; 0 | 39.8k; 0.44; 0 | 22.8k; 0.52; 0 |
| Artio, late, Magic | 1.04B | 86.6M; 0.66; 0 | 4.91M; 0.47; 3 | 96.0k; 0.48; 5 | 0; 0.39; 6 | 0; 0.37; 6 |
| Callisto, late, Ranged | 287.3M | 74.6M; 0.66; 0 | 41.5M; 0.44; 2 | 96.0k; 0.36; 5 | 0; 0.36; 6 | 0; 0.43; 6 |
| Calvar'ion, late, Melee | 1.85B | 243.2M + 1 gone (+1 n/c); 0.33; 0 | 170.3M + 1 gone (+1 n/c); 0.33; 0 | 96.0k; 0.16; 4 | 0; 0.16; 5 | 0; 0.22; 5 |
| Chaos Elemental, late, Ranged | 1.65B | 150.1M; 0.57; 0 | 56.3M; 0.47; 2 | 96.0k; 0.35; 5 | 0; 0.34; 6 | 0; 0.41; 6 |
| Chaos Fanatic, late, Ranged | 1.68B | 174.0M; 0.62; 0 | 41.5M; 0.43; 2 | 96.0k; 0.35; 5 | 0; 0.35; 6 | 0; 0.42; 6 |
| Crazy Archaeologist, late, Magic | 277.6M | 62.6M (+1 n/c); 0.56; 0 | 4.91M; 0.49; 4 | 17.6M; 0.25; 5 | 9.5k; 0.24; 6 | 9.5k; 0.38; 6 |
| King Black Dragon, late, Crossbow & shield | 360.8M | 161.8M; 0.69; 0 | 53.2M; 0.52; 2 | 30.6M; 0.47; 5 | 9.5k; 0.38; 6 | 0; 0.44; 7 |
| Scorpia, late, Magic | 277.6M | 62.6M (+1 n/c); 0.53; 0 | 4.91M; 0.45; 4 | 17.6M; 0.21; 5 | 9.5k; 0.20; 6 | 9.5k; 0.35; 6 |
| Spindel, late, Ranged | 287.3M | 74.6M; 0.64; 0 | 41.5M; 0.42; 2 | 96.0k; 0.36; 5 | 0; 0.36; 6 | 0; 0.43; 6 |
| Venenatis, late, Ranged | 1.68B | 174.0M; 0.38; 0 | 41.5M; 0.20; 2 | 96.0k; 0.12; 5 | 0; 0.11; 6 | 0; 0.18; 6 |
| Vet'ion, late, Melee | 1.85B | 243.2M + 1 gone (+1 n/c); 0.33; 0 | 170.3M + 1 gone (+1 n/c); 0.33; 0 | 96.0k; 0.16; 4 | 0; 0.16; 5 | 0; 0.22; 5 |

## Appendix C. Other settings

All tables: gp at risk (items gone for good; items not counted); coverage; empty slots.

### C.1 Four items kept (Protect Item), limit 25,000 gp

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 3.05M | 16.0k; 0.48; 0 | 0; 0.15; 5 | 16.0k; 0.48; 0 | 16.0k; 0.48; 0 | 16.0k; 0.48; 0 |
| Callisto, mid, Magic | 4.96M | 861k; 0.65; 0 | 173k + 1 gone; 0.49; 0 | 68.1k; 0.54; 0 | 68.1k; 0.54; 0 | 58.1k; 0.56; 0 |
| Calvar'ion, mid, Melee | 5.31M | 438k + 1 gone; 0.66; 0 | 438k + 1 gone; 0.66; 0 | 67.1k; 0.53; 0 | 27.8k; 0.45; 0 | 22.6k; 0.55; 0 |
| Chaos Elemental, mid, Melee | 4.43M | 462k; 0.72; 0 | 406k; 0.65; 0 | 84.4k; 0.60; 0 | 45.1k; 0.53; 0 | 49.9k; 0.62; 0 |
| Chaos Fanatic, mid, Ranged | 2.47M | 18.1k; 0.56; 0 | 0; 0.15; 6 | 18.1k; 0.56; 0 | 18.1k; 0.56; 0 | 18.1k; 0.56; 0 |
| Crazy Archaeologist, mid, Magic | 4.17M | 485k; 0.51; 0 | 176k; 0.51; 0 | 97.4k; 0.46; 0 | 58.1k; 0.46; 0 | 58.1k; 0.46; 0 |
| King Black Dragon, mid, Crossbow & shield | 5.32M | 26.8k; 0.48; 0 | 17.4k; 0.43; 1 | 26.8k; 0.48; 0 | 26.8k; 0.48; 0 | 26.8k; 0.48; 0 |
| Scorpia, mid, Magic | 4.14M | 463k; 0.47; 0 | 154k; 0.47; 0 | 75.2k; 0.43; 0 | 35.9k; 0.43; 0 | 35.9k; 0.43; 0 |
| Spindel, mid, Ranged | 2.49M | 38.7k; 0.43; 0 | 29.3k; 0.38; 1 | 38.7k; 0.43; 0 | 38.7k; 0.43; 0 | 38.7k; 0.43; 0 |
| Venenatis, mid, Ranged | 224k | 29.5k; 0.45; 0 | 22.1k; 0.41; 1 | 29.5k; 0.45; 0 | 29.5k; 0.45; 0 | 29.5k; 0.45; 0 |
| Vet'ion, mid, Melee | 5.31M | 438k + 1 gone; 0.66; 0 | 438k + 1 gone; 0.66; 0 | 67.1k; 0.55; 0 | 27.8k; 0.47; 0 | 22.6k; 0.55; 0 |
| Artio, late, Magic | 1.04B | 45.0M; 0.66; 0 | 472k; 0.47; 3 | 96.0k; 0.49; 4 | 0; 0.40; 5 | 0; 0.46; 5 |
| Callisto, late, Ranged | 287.3M | 35.3M; 0.66; 0 | 37.1M; 0.44; 2 | 96.0k; 0.37; 4 | 0; 0.36; 5 | 0; 0.43; 5 |
| Calvar'ion, late, Melee | 1.85B | 131.3M + 1 gone (+1 n/c); 0.33; 0 | 115.8M + 1 gone (+1 n/c); 0.33; 0 | 96.0k; 0.17; 3 | 0; 0.16; 4 | 0; 0.23; 4 |
| Chaos Elemental, late, Ranged | 1.65B | 95.5M; 0.57; 0 | 37.1M; 0.47; 2 | 96.0k; 0.35; 4 | 0; 0.35; 5 | 0; 0.41; 5 |
| Chaos Fanatic, late, Ranged | 1.68B | 119.5M; 0.62; 0 | 37.1M; 0.43; 2 | 96.0k; 0.45; 4 | 0; 0.44; 5 | 0; 0.51; 5 |
| Crazy Archaeologist, late, Magic | 277.6M | 41.7M (+1 n/c); 0.56; 0 | 472k; 0.49; 4 | 17.6M; 0.25; 4 | 9.5k; 0.25; 5 | 9.5k; 0.39; 5 |
| King Black Dragon, late, Crossbow & shield | 360.8M | 118.7M; 0.69; 0 | 48.8M; 0.52; 2 | 30.6M; 0.47; 4 | 9.5k; 0.47; 5 | 0; 0.53; 6 |
| Scorpia, late, Magic | 277.6M | 41.7M (+1 n/c); 0.53; 0 | 472k; 0.45; 4 | 17.6M; 0.21; 4 | 9.5k; 0.21; 5 | 9.5k; 0.35; 5 |
| Spindel, late, Ranged | 287.3M | 35.3M; 0.64; 0 | 37.1M; 0.42; 2 | 96.0k; 0.37; 4 | 0; 0.36; 5 | 0; 0.43; 5 |
| Venenatis, late, Ranged | 1.68B | 119.5M; 0.38; 0 | 37.1M; 0.20; 2 | 96.0k; 0.21; 4 | 0; 0.20; 5 | 0; 0.27; 5 |
| Vet'ion, late, Melee | 1.85B | 131.3M + 1 gone (+1 n/c); 0.33; 0 | 115.8M + 1 gone (+1 n/c); 0.33; 0 | 96.0k; 0.17; 3 | 0; 0.16; 4 | 0; 0.23; 4 |

### C.2 One item kept (skulled, Protect Item), mid bank, limit 25,000 gp

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 3.05M | 198k; 0.48; 0 | 0; 0.06; 8 | 70.5k; 0.45; 0 | 31.2k; 0.45; 0 | 35.8k; 0.43; 0 |
| Callisto, mid, Magic | 4.96M | 3.70M; 0.65; 0 | 498k + 1 gone; 0.48; 0 | 949k; 0.46; 0 | 78.3k; 0.38; 0 | 78.3k; 0.38; 0 |
| Calvar'ion, mid, Melee | 5.31M | 1.55M + 1 gone; 0.66; 0 | 568k + 1 gone; 0.62; 0 | 872k; 0.49; 0 | 46.8k; 0.41; 0 | 46.8k; 0.41; 0 |
| Chaos Elemental, mid, Melee | 4.43M | 1.57M; 0.72; 0 | 603k; 0.66; 0 | 850k; 0.49; 0 | 74.1k; 0.47; 0 | 74.1k; 0.47; 0 |
| Chaos Fanatic, mid, Ranged | 2.47M | 203k; 0.56; 0 | 0; 0.15; 8 | 75.4k; 0.52; 0 | 36.0k; 0.52; 0 | 36.0k; 0.52; 0 |
| Crazy Archaeologist, mid, Magic | 4.17M | 2.91M; 0.51; 0 | 189k + 1 gone; 0.48; 0 | 949k; 0.43; 0 | 78.3k; 0.43; 0 | 78.3k; 0.43; 0 |
| King Black Dragon, mid, Crossbow & shield | 5.32M | 2.46M; 0.48; 0 | 32.5k; 0.43; 1 | 74.1k; 0.44; 0 | 34.8k; 0.44; 0 | 44.8k; 0.40; 0 |
| Scorpia, mid, Magic | 4.14M | 2.89M; 0.47; 0 | 167k + 1 gone; 0.43; 0 | 966k; 0.40; 0 | 56.1k; 0.40; 0 | 56.1k; 0.40; 0 |
| Spindel, mid, Ranged | 2.49M | 224k; 0.43; 0 | 44.4k; 0.38; 1 | 96.0k; 0.39; 0 | 56.6k; 0.39; 0 | 56.6k; 0.39; 0 |
| Venenatis, mid, Ranged | 224k | 93.9k; 0.45; 0 | 44.4k; 0.41; 1 | 93.9k; 0.45; 0 | 54.5k; 0.45; 0 | 51.3k; 0.41; 0 |
| Vet'ion, mid, Melee | 5.31M | 1.55M + 1 gone; 0.66; 0 | 568k + 1 gone; 0.64; 0 | 872k; 0.50; 0 | 46.8k; 0.42; 0 | 46.8k; 0.42; 0 |

### C.3 No item kept (skulled), mid bank, limit 25,000 gp

The weapon is never replaced, so with nothing kept it is the largest part of every figure of R here: a Trident of the Seas at 878,000 gp, an Abyssal whip at 786,000 gp.

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 3.05M | 3.05M; 0.48; 0 | 750; 0.06; 8 | 80.7k; 0.43; 0 | 41.3k; 0.43; 0 | 41.3k; 0.43; 0 |
| Callisto, mid, Magic | 4.96M | 4.96M; 0.65; 0 | 1.38M + 1 gone; 0.48; 0 | 956k; 0.38; 0 | 956k; 0.38; 0 | 956k; 0.38; 0 |
| Calvar'ion, mid, Melee | 5.31M | 5.31M + 1 gone; 0.66; 0 | 1.35M + 1 gone; 0.62; 0 | 872k; 0.49; 0 | 833k; 0.41; 0 | 833k; 0.41; 0 |
| Chaos Elemental, mid, Melee | 4.43M | 4.43M; 0.72; 0 | 1.39M; 0.66; 0 | 860k; 0.47; 0 | 860k; 0.47; 0 | 860k; 0.47; 0 |
| Chaos Fanatic, mid, Ranged | 2.47M | 2.47M; 0.56; 0 | 750; 0.15; 8 | 75.6k; 0.52; 0 | 36.2k; 0.52; 0 | 36.2k; 0.52; 0 |
| Crazy Archaeologist, mid, Magic | 4.17M | 4.17M; 0.51; 0 | 1.07M + 1 gone; 0.48; 0 | 956k; 0.43; 0 | 956k; 0.43; 0 | 956k; 0.43; 0 |
| King Black Dragon, mid, Crossbow & shield | 5.32M | 5.32M; 0.48; 0 | 163k; 0.43; 1 | 84.3k; 0.40; 0 | 45.0k; 0.40; 0 | 45.0k; 0.40; 0 |
| Scorpia, mid, Magic | 4.14M | 4.14M; 0.47; 0 | 1.04M + 1 gone; 0.43; 0 | 973k; 0.40; 0 | 934k; 0.40; 0 | 934k; 0.40; 0 |
| Spindel, mid, Ranged | 2.49M | 2.49M; 0.43; 0 | 174k; 0.38; 1 | 96.2k; 0.39; 0 | 56.8k; 0.39; 0 | 56.8k; 0.39; 0 |
| Venenatis, mid, Ranged | 224k | 224k; 0.45; 0 | 174k; 0.41; 1 | 96.2k; 0.41; 0 | 56.8k; 0.41; 0 | 56.8k; 0.41; 0 |
| Vet'ion, mid, Melee | 5.31M | 5.31M + 1 gone; 0.66; 0 | 1.35M + 1 gone; 0.64; 0 | 872k; 0.50; 0 | 833k; 0.42; 0 | 833k; 0.42; 0 |

### C.4 Three items kept, mid bank, limit and cap 10,000 gp

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 10k | R limit 10k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 3.05M | 23.4k; 0.48; 0 | 0; 0.15; 6 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 |
| Callisto, mid, Magic | 4.96M | 1.65M; 0.65; 0 | 488k + 1 gone; 0.49; 0 | 68.3k; 0.54; 0 | 19.3k; 0.42; 1 | 22.0k; 0.42; 0 |
| Calvar'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.50; 0 | 23.9k; 0.37; 0 | 22.8k; 0.50; 0 |
| Chaos Elemental, mid, Melee | 4.43M | 592k; 0.72; 0 | 592k; 0.70; 0 | 96.4k; 0.57; 0 | 24.1k; 0.44; 0 | 28.6k; 0.51; 0 |
| Chaos Fanatic, mid, Ranged | 2.47M | 28.2k; 0.56; 0 | 0; 0.15; 6 | 28.2k; 0.56; 0 | 18.1k; 0.50; 1 | 20.3k; 0.52; 0 |
| Crazy Archaeologist, mid, Magic | 4.17M | 861k; 0.51; 0 | 179k; 0.51; 0 | 68.3k; 0.43; 0 | 19.3k; 0.28; 1 | 22.0k; 0.37; 0 |
| King Black Dragon, mid, Crossbow & shield | 5.32M | 71.6k; 0.48; 0 | 26.8k; 0.43; 1 | 71.6k; 0.48; 0 | 32.3k; 0.48; 0 | 29.1k; 0.44; 0 |
| Scorpia, mid, Magic | 4.14M | 839k; 0.47; 0 | 157k; 0.47; 0 | 85.4k; 0.40; 0 | 19.9k; 0.31; 1 | 22.6k; 0.39; 0 |
| Spindel, mid, Ranged | 2.49M | 48.8k; 0.43; 0 | 38.7k; 0.38; 1 | 48.8k; 0.43; 0 | 32.5k; 0.34; 1 | 30.9k; 0.35; 0 |
| Venenatis, mid, Ranged | 224k | 38.9k; 0.45; 0 | 29.5k; 0.41; 1 | 38.9k; 0.45; 0 | 32.7k; 0.40; 0 | 25.6k; 0.37; 0 |
| Vet'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.52; 0 | 23.9k; 0.39; 0 | 22.8k; 0.52; 0 |

### C.5 Three items kept, mid bank, limit and cap 50,000 gp

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 50k | R limit 50k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 3.05M | 23.4k; 0.48; 0 | 0; 0.15; 6 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 |
| Callisto, mid, Magic | 4.96M | 1.65M; 0.65; 0 | 488k + 1 gone; 0.49; 0 | 68.3k; 0.54; 0 | 108k; 0.54; 0 | 100k; 0.48; 0 |
| Calvar'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.50; 0 | 79.1k; 0.50; 0 | 62.1k; 0.58; 0 |
| Chaos Elemental, mid, Melee | 4.43M | 592k; 0.72; 0 | 592k; 0.70; 0 | 96.4k; 0.57; 0 | 96.4k; 0.57; 0 | 89.4k; 0.62; 0 |
| Chaos Fanatic, mid, Ranged | 2.47M | 28.2k; 0.56; 0 | 0; 0.15; 6 | 28.2k; 0.56; 0 | 28.2k; 0.56; 0 | 28.2k; 0.56; 0 |
| Crazy Archaeologist, mid, Magic | 4.17M | 861k; 0.51; 0 | 179k; 0.51; 0 | 68.3k; 0.43; 0 | 108k; 0.43; 0 | 100k; 0.46; 0 |
| King Black Dragon, mid, Crossbow & shield | 5.32M | 71.6k; 0.48; 0 | 26.8k; 0.43; 1 | 71.6k; 0.48; 0 | 71.6k; 0.48; 0 | 71.6k; 0.48; 0 |
| Scorpia, mid, Magic | 4.14M | 839k; 0.47; 0 | 157k; 0.47; 0 | 85.4k; 0.40; 0 | 85.4k; 0.40; 0 | 77.9k; 0.43; 0 |
| Spindel, mid, Ranged | 2.49M | 48.8k; 0.43; 0 | 38.7k; 0.38; 1 | 48.8k; 0.43; 0 | 48.8k; 0.43; 0 | 48.8k; 0.43; 0 |
| Venenatis, mid, Ranged | 224k | 38.9k; 0.45; 0 | 29.5k; 0.41; 1 | 38.9k; 0.45; 0 | 38.9k; 0.45; 0 | 38.9k; 0.45; 0 |
| Vet'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.52; 0 | 79.1k; 0.52; 0 | 62.1k; 0.60; 0 |

### C.6 Three items kept, mid bank, limit and cap 100,000 gp

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 100k | R limit 100k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 3.05M | 23.4k; 0.48; 0 | 0; 0.15; 6 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 |
| Callisto, mid, Magic | 4.96M | 1.65M; 0.65; 0 | 488k + 1 gone; 0.49; 0 | 68.3k; 0.54; 0 | 108k; 0.54; 0 | 100k; 0.48; 0 |
| Calvar'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.50; 0 | 79.1k; 0.50; 0 | 62.1k; 0.58; 0 |
| Chaos Elemental, mid, Melee | 4.43M | 592k; 0.72; 0 | 592k; 0.70; 0 | 96.4k; 0.57; 0 | 96.4k; 0.57; 0 | 89.4k; 0.62; 0 |
| Chaos Fanatic, mid, Ranged | 2.47M | 28.2k; 0.56; 0 | 0; 0.15; 6 | 28.2k; 0.56; 0 | 28.2k; 0.56; 0 | 28.2k; 0.56; 0 |
| Crazy Archaeologist, mid, Magic | 4.17M | 861k; 0.51; 0 | 179k; 0.51; 0 | 68.3k; 0.43; 0 | 108k; 0.43; 0 | 100k; 0.46; 0 |
| King Black Dragon, mid, Crossbow & shield | 5.32M | 71.6k; 0.48; 0 | 26.8k; 0.43; 1 | 71.6k; 0.48; 0 | 71.6k; 0.48; 0 | 71.6k; 0.48; 0 |
| Scorpia, mid, Magic | 4.14M | 839k; 0.47; 0 | 157k; 0.47; 0 | 85.4k; 0.40; 0 | 85.4k; 0.40; 0 | 77.9k; 0.43; 0 |
| Spindel, mid, Ranged | 2.49M | 48.8k; 0.43; 0 | 38.7k; 0.38; 1 | 48.8k; 0.43; 0 | 48.8k; 0.43; 0 | 48.8k; 0.43; 0 |
| Venenatis, mid, Ranged | 224k | 38.9k; 0.45; 0 | 29.5k; 0.41; 1 | 38.9k; 0.45; 0 | 38.9k; 0.45; 0 | 38.9k; 0.45; 0 |
| Vet'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.52; 0 | 79.1k; 0.52; 0 | 62.1k; 0.60; 0 |

### C.7 Three items kept, early and edge bank, limit 25,000 gp

The early bank holds nothing over the limit: R changes no pick. The edge bank is a set of edge cases and no account.

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, early, Ranged | 18.4k | 9.9k; 0.13; 1 | 1.4k; 0.11; 2 | 9.9k; 0.13; 1 | 9.9k; 0.13; 1 | 9.9k; 0.13; 1 |
| Callisto, early, Magic | 17.5k | 8.7k; 0.18; 1 | 2.4k; 0.14; 1 | 1.7k; 0.18; 2 | 8.7k; 0.18; 1 | 8.7k; 0.18; 1 |
| Calvar'ion, early, Melee | 85.8k | 17.4k; 0.21; 1 | 9.2k; 0.21; 1 | 17.4k; 0.21; 1 | 17.4k; 0.21; 1 | 17.4k; 0.21; 1 |
| Chaos Elemental, early, Melee | 105k | 33.9k; 0.13; 0 | 9.8k; 0.13; 0 | 18.9k; 0.13; 0 | 33.9k; 0.13; 0 | 33.9k; 0.13; 0 |
| Chaos Fanatic, early, Ranged | 18.4k | 9.9k; 0.09; 1 | 1.4k; 0.08; 2 | 9.9k; 0.09; 1 | 9.9k; 0.09; 1 | 9.9k; 0.09; 1 |
| Crazy Archaeologist, early, Magic | 18.4k | 9.1k; 0.13; 1 | 9.1k; 0.13; 1 | 2.1k; 0.13; 2 | 9.1k; 0.13; 1 | 9.1k; 0.13; 1 |
| King Black Dragon, early, Melee | 54.1k | 11.4k; 0.22; 1 | 10.0k; 0.22; 1 | 11.4k; 0.22; 1 | 11.4k; 0.22; 1 | 11.4k; 0.22; 1 |
| Scorpia, early, Magic | 18.3k | 9.5k; 0.22; 0 | 1.1k; 0.16; 3 | 1.7k; 0.19; 2 | 9.5k; 0.22; 0 | 9.5k; 0.22; 0 |
| Spindel, early, Melee | 85.8k | 17.4k; 0.22; 1 | 9.2k; 0.22; 1 | 17.4k; 0.22; 1 | 17.4k; 0.22; 1 | 17.4k; 0.22; 1 |
| Venenatis, early, Melee | 85.8k | 17.4k; 0.22; 1 | 9.2k; 0.22; 1 | 17.4k; 0.22; 1 | 17.4k; 0.22; 1 | 17.4k; 0.22; 1 |
| Vet'ion, early, Melee | 85.8k | 17.4k; 0.21; 1 | 9.2k; 0.21; 1 | 17.4k; 0.21; 1 | 17.4k; 0.21; 1 | 17.4k; 0.21; 1 |
| Artio, edge, Ranged | 32.6k | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 |
| Callisto, edge, Ranged | 32.6k | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 |
| Calvar'ion, edge, Melee | 819k | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 |
| Chaos Elemental, edge, Melee | 819k | 0; 0.11; 8 | 0; 0.11; 8 | 0; 0.11; 8 | 0; 0.11; 8 | 0; 0.11; 8 |
| Chaos Fanatic, edge, Ranged | 32.6k | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 |
| Crazy Archaeologist, edge, Magic | 32.6k | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 |
| King Black Dragon, edge, Melee | 819k | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 |
| Scorpia, edge, Magic | 32.6k | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 | 0; 0.00; 9 |
| Spindel, edge, Melee | 819k | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 |
| Venenatis, edge, Melee | 819k | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 |
| Vet'ion, edge, Melee | 819k | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 | 0; 0.02; 8 |

### C.8 Three items kept, every gear table of the eleven bosses, limit 25,000 gp

The full tables are in `out/sim-k3-all.md`.

| Boss, bank, variant | Total value | normal | S sketch | B budget 100k | C cap 25k | R limit 25k |
| --- | --- | --- | --- | --- | --- | --- |
| Artio, mid, Ranged | 3.05M | 23.4k; 0.48; 0 | 0; 0.15; 6 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 | 23.4k; 0.48; 0 |
| Artio, mid, Magic (not the default) | 4.96M | 1.65M; 0.46; 0 | 488k; 0.46; 0 | 68.3k; 0.35; 0 | 68.3k; 0.35; 0 | 60.8k; 0.37; 0 |
| Callisto, mid, Ranged (not the default) | 3.07M | 38.9k; 0.55; 0 | 38.9k; 0.55; 0 | 38.9k; 0.55; 0 | 38.9k; 0.55; 0 | 38.9k; 0.55; 0 |
| Callisto, mid, Magic | 4.96M | 1.65M; 0.65; 0 | 488k + 1 gone; 0.49; 0 | 68.3k; 0.54; 0 | 68.3k; 0.54; 0 | 60.8k; 0.48; 0 |
| Calvar'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.50; 0 | 39.8k; 0.42; 0 | 22.8k; 0.50; 0 |
| Chaos Elemental, mid, Ranged (not the default) | 12.7M | 72.3k; 0.46; 0 | 72.3k; 0.46; 0 | 72.3k; 0.46; 0 | 33.0k; 0.46; 0 | 29.8k; 0.43; 0 |
| Chaos Elemental, mid, Melee | 4.43M | 592k; 0.72; 0 | 592k; 0.70; 0 | 96.4k; 0.57; 0 | 57.1k; 0.50; 0 | 50.1k; 0.56; 0 |
| Chaos Fanatic, mid, Ranged | 2.47M | 28.2k; 0.56; 0 | 0; 0.15; 6 | 28.2k; 0.56; 0 | 28.2k; 0.56; 0 | 28.2k; 0.56; 0 |
| Crazy Archaeologist, mid, Magic | 4.17M | 861k; 0.51; 0 | 179k; 0.51; 0 | 68.3k; 0.43; 0 | 68.3k; 0.43; 0 | 60.8k; 0.46; 0 |
| King Black Dragon, mid, Melee (not the default) | 8.17M | 774k; 0.61; 0 | 578k; 0.61; 0 | 76.9k; 0.48; 0 | 37.5k; 0.40; 0 | 35.8k; 0.49; 0 |
| King Black Dragon, mid, Melee Gravestone method (not the default) | 8.17M | 767k + 1 gone; 0.49; 0 | 767k + 1 gone; 0.49; 0 | 76.9k; 0.34; 0 | 37.5k; 0.31; 0 | 35.8k; 0.36; 0 |
| King Black Dragon, mid, Twisted Bow / Bowfa (not the default) | 5.31M | 62.9k; 0.34; 0 | 0; 0.02; 6 | 62.9k; 0.34; 0 | 23.6k; 0.34; 0 | 28.2k; 0.29; 0 |
| King Black Dragon, mid, Crossbow & shield | 5.32M | 71.6k; 0.48; 0 | 26.8k; 0.43; 1 | 71.6k; 0.48; 0 | 32.3k; 0.48; 0 | 37.0k; 0.43; 0 |
| King Black Dragon, mid, Gravestone method (not the default) | 5.32M | 71.6k; 0.41; 0 | 26.8k; 0.36; 1 | 71.6k; 0.41; 0 | 32.3k; 0.41; 0 | 37.0k; 0.36; 0 |
| Scorpia, mid, Magic | 4.14M | 839k; 0.47; 0 | 157k; 0.47; 0 | 85.4k; 0.40; 0 | 46.1k; 0.40; 0 | 38.6k; 0.43; 0 |
| Spindel, mid, Melee (not the default) | 5.32M | 578k + 1 gone; 0.61; 0 | 448k + 1 gone; 0.61; 0 | 89.3k; 0.44; 0 | 50.0k; 0.42; 0 | 33.0k; 0.49; 0 |
| Spindel, mid, Ranged | 2.49M | 48.8k; 0.43; 0 | 38.7k; 0.38; 1 | 48.8k; 0.43; 0 | 48.8k; 0.43; 0 | 48.8k; 0.43; 0 |
| Venenatis, mid, Melee (not the default) | 5.32M | 578k + 1 gone; 0.61; 0 | 448k + 1 gone; 0.61; 0 | 89.3k; 0.44; 0 | 50.0k; 0.42; 0 | 33.0k; 0.49; 0 |
| Venenatis, mid, Ranged | 224k | 38.9k; 0.45; 0 | 29.5k; 0.41; 1 | 38.9k; 0.45; 0 | 38.9k; 0.45; 0 | 38.9k; 0.45; 0 |
| Vet'ion, mid, Melee | 5.31M | 568k + 1 gone; 0.66; 0 | 568k + 1 gone; 0.66; 0 | 79.1k; 0.52; 0 | 39.8k; 0.44; 0 | 22.8k; 0.52; 0 |
| Artio, late, Ranged (not the default) | 287.3M | 74.6M; 0.64; 0 | 41.5M; 0.44; 2 | 96.0k; 0.41; 5 | 0; 0.36; 6 | 0; 0.43; 6 |
| Artio, late, Magic | 1.04B | 86.6M; 0.66; 0 | 4.91M; 0.47; 3 | 96.0k; 0.48; 5 | 0; 0.39; 6 | 0; 0.37; 6 |
| Callisto, late, Ranged | 287.3M | 74.6M; 0.66; 0 | 41.5M; 0.44; 2 | 96.0k; 0.36; 5 | 0; 0.36; 6 | 0; 0.43; 6 |
| Callisto, late, Magic (not the default) | 277.6M | 62.6M (+1 n/c); 0.53; 0 | 4.91M; 0.45; 4 | 17.6M; 0.21; 5 | 9.5k; 0.20; 6 | 9.5k; 0.35; 6 |
| Calvar'ion, late, Melee | 1.85B | 243.2M + 1 gone (+1 n/c); 0.33; 0 | 170.3M + 1 gone (+1 n/c); 0.33; 0 | 96.0k; 0.16; 4 | 0; 0.16; 5 | 0; 0.22; 5 |
| Chaos Elemental, late, Ranged | 1.65B | 150.1M; 0.57; 0 | 56.3M; 0.47; 2 | 96.0k; 0.35; 5 | 0; 0.34; 6 | 0; 0.41; 6 |
| Chaos Elemental, late, Melee (not the default) | 747.1M | 249.0M + 1 gone (+1 n/c); 0.54; 0 | 22.1M + 1 gone (+1 n/c); 0.47; 1 | 16.7M; 0.23; 5 | 9.5k; 0.22; 6 | 9.5k; 0.35; 6 |
| Chaos Fanatic, late, Ranged | 1.68B | 174.0M; 0.62; 0 | 41.5M; 0.43; 2 | 96.0k; 0.35; 5 | 0; 0.35; 6 | 0; 0.42; 6 |
| Crazy Archaeologist, late, Magic | 277.6M | 62.6M (+1 n/c); 0.56; 0 | 4.91M; 0.49; 4 | 17.6M; 0.25; 5 | 9.5k; 0.24; 6 | 9.5k; 0.38; 6 |
| King Black Dragon, late, Melee (not the default) | 740.6M | 242.6M + 1 gone (+1 n/c); 0.61; 0 | 87.3M + 1 gone (+1 n/c); 0.54; 1 | 47.5M; 0.31; 5 | 9.5k; 0.30; 6 | 9.5k; 0.42; 6 |
| King Black Dragon, late, Melee Gravestone method (not the default) | 740.6M | 242.6M + 1 gone (+1 n/c); 0.97; 0 | 56.8M + 1 gone (+1 n/c); 0.67; 2 | 47.5M; 0.55; 5 | 9.5k; 0.46; 6 | 9.5k; 0.42; 6 |
| King Black Dragon, late, Twisted Bow / Bowfa (not the default) | 1.68B | 174.0M; 0.62; 0 | 41.5M; 0.44; 2 | 96.0k; 0.38; 5 | 0; 0.37; 6 | 0; 0.44; 6 |
| King Black Dragon, late, Crossbow & shield | 360.8M | 161.8M; 0.69; 0 | 53.2M; 0.52; 2 | 30.6M; 0.47; 5 | 9.5k; 0.38; 6 | 0; 0.44; 7 |
| King Black Dragon, late, Gravestone method (not the default) | 1.68B | 174.0M; 0.91; 0 | 174.0M; 0.91; 0 | 96.0k; 0.46; 5 | 0; 0.46; 6 | 0; 0.44; 6 |
| Scorpia, late, Magic | 277.6M | 62.6M (+1 n/c); 0.53; 0 | 4.91M; 0.45; 4 | 17.6M; 0.21; 5 | 9.5k; 0.20; 6 | 9.5k; 0.35; 6 |
| Spindel, late, Melee (not the default) | 1.89B | 278.8M + 1 gone (+1 n/c); 0.24; 0 | 186.9M + 1 gone (+1 n/c); 0.24; 0 | 96.0k; 0.07; 5 | 0; 0.07; 6 | 0; 0.13; 6 |
| Spindel, late, Ranged | 287.3M | 74.6M; 0.64; 0 | 41.5M; 0.42; 2 | 96.0k; 0.36; 5 | 0; 0.36; 6 | 0; 0.43; 6 |
| Venenatis, late, Melee (not the default) | 1.89B | 278.8M + 1 gone (+1 n/c); 0.24; 0 | 186.9M + 1 gone (+1 n/c); 0.24; 0 | 96.0k; 0.07; 5 | 0; 0.07; 6 | 0; 0.13; 6 |
| Venenatis, late, Ranged | 1.68B | 174.0M; 0.38; 0 | 41.5M; 0.20; 2 | 96.0k; 0.12; 5 | 0; 0.11; 6 | 0; 0.18; 6 |
| Vet'ion, late, Melee | 1.85B | 243.2M + 1 gone (+1 n/c); 0.33; 0 | 170.3M + 1 gone (+1 n/c); 0.33; 0 | 96.0k; 0.16; 4 | 0; 0.16; 5 | 0; 0.22; 5 |

### C.9 The default variant with the risk-aware picks

Made by `scripts/f-default.mjs`: the table §8.2 puts first when the coverage is that of the picks of rule R (section 4).

```
Artio                mid   today: Ranged (0.482)  with the rule: Ranged (0.482)   [Ranged 0.482; Magic 0.366]
Callisto             mid   today: Magic (0.653)  with the rule: Ranged (0.554)   <-- CHANGES   [Ranged 0.554; Magic 0.478]
Calvar'ion           mid   today: Melee (0.661)  with the rule: Melee (0.503)   [Melee 0.503 fill-weapon]
Chaos Elemental      mid   today: Melee (0.717)  with the rule: Melee (0.557)   [Ranged 0.428; Melee 0.557]
Chaos Fanatic        mid   today: Ranged (0.558)  with the rule: Ranged (0.558)   [Ranged 0.558]
Crazy Archaeologist  mid   today: Magic (0.508)  with the rule: Magic (0.463)   [Magic 0.463]
King Black Dragon    mid   today: Crossbow & shield (0.477)  with the rule: Crossbow & shield (0.431)   [Melee 0.486 fill-weapon; Melee Gravestone method 0.356 fill-weapon special; Twisted Bow / Bowfa 0.286 fill-weapon; Crossbow & shield 0.431; Gravestone method 0.365 special]
Scorpia              mid   today: Magic (0.467)  with the rule: Magic (0.433)   [Magic 0.433]
Spindel              mid   today: Ranged (0.428)  with the rule: Ranged (0.428)   [Melee 0.491 fill-weapon; Ranged 0.428]
Venenatis            mid   today: Ranged (0.446)  with the rule: Ranged (0.446)   [Melee 0.491 fill-weapon; Ranged 0.446]
Vet'ion              mid   today: Melee (0.661)  with the rule: Melee (0.520)   [Melee 0.520 fill-weapon]
Artio                late  today: Magic (0.657)  with the rule: Ranged (0.427)   <-- CHANGES   [Ranged 0.427; Magic 0.373]
Callisto             late  today: Ranged (0.657)  with the rule: Ranged (0.427)   [Ranged 0.427; Magic 0.346]
Calvar'ion           late  today: Melee (0.331)  with the rule: Melee (0.223)   [Melee 0.223 fill-weapon]
Chaos Elemental      late  today: Ranged (0.567)  with the rule: Ranged (0.409)   [Ranged 0.409; Melee 0.348]
Chaos Fanatic        late  today: Ranged (0.616)  with the rule: Ranged (0.418)   [Ranged 0.418]
Crazy Archaeologist  late  today: Magic (0.565)  with the rule: Magic (0.383)   [Magic 0.383]
King Black Dragon    late  today: Crossbow & shield (0.690)  with the rule: Crossbow & shield (0.442)   [Melee 0.425; Melee Gravestone method 0.425 special; Twisted Bow / Bowfa 0.439; Crossbow & shield 0.442; Gravestone method 0.439 special]
Scorpia              late  today: Magic (0.527)  with the rule: Magic (0.346)   [Magic 0.346]
Spindel              late  today: Ranged (0.639)  with the rule: Ranged (0.427)   [Melee 0.132 fill-weapon; Ranged 0.427]
Venenatis            late  today: Ranged (0.377)  with the rule: Ranged (0.180)   [Melee 0.132 fill-weapon; Ranged 0.180 fill-weapon]
Vet'ion              late  today: Melee (0.331)  with the rule: Melee (0.223)   [Melee 0.223 fill-weapon]

2 of 22 boss-bank pairs open on another table
```

## Appendix D. Evidence index

Made by `node scripts/evidence.mjs`. Each row names the saved line where the wiki's sentence stands; `node scripts/evidence.mjs --print` prints the sentences. The paths are relative to this folder, except those of the saved data of stage 2a.

| Id | Cited for | Page (revision, date) | Saved wikitext, line |
| --- | --- | --- | --- |
| K1 | not skulled: the three most valuable items carried are kept; which value decides; ties by place in the inventory | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:15 |
| K2 | Protect Item keeps one more item, also when skulled | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:16 |
| K3 | the four numbers: 4, 3, 1, 0 | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:35 |
| K4 | order of value: effective Grand Exchange value first, alchemy value where there is none | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:284 |
| K5 | an untradeable item among the three most valuable takes one of the three places | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:288 |
| K6 | untradeable items are compared by their own value, with exceptions (Barrows gloves 74,400) | Value (rev 15271961, 2026-07-22) | wiki/Value.wiki.txt:23 |
| K7 | the in-game interface works with Grand Exchange guide prices and repair costs; where it is found | Items Kept on Death (Interface) (rev 15248577, 2026-07-02) | wiki/Items_Kept_on_Death_Interface_.wiki.txt:17 |
| K8 | the interface is in the Worn Equipment tab | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:4 |
| K9 | Barrows equipment is compared by the value of its broken version | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:203 |
| K10 | Avernic defender: compared at 600,000 | Avernic defender (rev 15365476, 2026-10-05) | wiki/Avernic_defender.wiki.txt:50 |
| P1 | Protect Item does not work on High Risk worlds | Protect Item (rev 15366065, 2026-10-05) | wiki/Protect_Item.wiki.txt:16 |
| P2 | High Risk worlds: all items lost on a PvP death | World (rev 15370664, 2026-10-11) | wiki/World.wiki.txt:571 |
| S1 | skulled: nothing kept, or one item with Protect Item | Skull (status) (rev 15231473, 2026-06-10) | wiki/Skull_status_.wiki.txt:10 |
| S2 | how a skull is got | Skull (status) (rev 15231473, 2026-06-10) | wiki/Skull_status_.wiki.txt:12 |
| S3 | the PK Skull Prevention setting | Skull (status) (rev 15231473, 2026-06-10) | wiki/Skull_status_.wiki.txt:22 |
| S4 | 3-iteming: keep ammunition and stackable items to a minimum; turn skull prevention on | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:246 |
| S5 | the amulet of avarice skulls its wearer | Amulet of avarice (rev 15355186, 2026-09-24) | wiki/Amulet_of_avarice.wiki.txt:25 |
| D1 | killed by a player in the Wilderness: every item not kept drops for the killer | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:228 |
| D2 | killed by a monster in the Wilderness without recent player damage: a normal PvM death | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:301 |
| D3 | change of 27 May 2026: 30 seconds without player combat makes a death a PvM death | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:751 |
| D4 | PvM death: the other items go to a grave where the player died | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:291 |
| D5 | in the Wilderness food, potions and the phoenix necklace are deleted | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:153 |
| D6 | a PvM death in the Wilderness moves an existing grave there | Grave (rev 15352580, 2026-09-21) | wiki/Grave.wiki.txt:36 |
| D7 | grave fees by item value | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:253 |
| D8 | Revenant Caves: a death to a revenant counts as a PvP death | Revenant Caves (rev 15274504, 2026-07-25) | wiki/Revenant_Caves.wiki.txt:26 |
| D9 | above level 20: some untradeable items become coins unless locked; others break; others go to the grave | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:162 |
| D10 | PvP death above level 20 in full | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:308 |
| D11 | PvP death below level 20 in full | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:306 |
| D12 | PvP worlds: death rules follow the real Wilderness level | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:143 |
| U1 | breakable items that do not break above level 20 are lost for good there unless locked; the table of repair costs follows | (broken) (rev 15368866, 2026-10-08) | wiki/_broken_.wiki.txt:7 |
| U2 | a locked item is broken up to level 20 and mangled above it; the list of lockable items follows | (l) (rev 15350283, 2026-09-18) | wiki/_l_.wiki.txt:2 |
| U3 | a mangled item costs 500,000 to repair | (mangled) (rev 15314627, 2026-08-20) | wiki/_mangled_.wiki.txt:2 |
| U4 | PvM death anywhere: locked items stay with the player | (l) (rev 15350283, 2026-09-18) | wiki/_l_.wiki.txt:6 |
| U5 | table row Fire cape: PvM to the grave unbroken, PvP kept broken, the killer gets the repair cost | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:87 |
| U6 | table row Slayer helmets | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:97 |
| U7 | table row degradeable items | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:63 |
| U8 | table row chargeable items | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:107 |
| U9 | table row purchasable quest reward items with combat stats | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:92 |
| U10 | exceptions: ring of wealth (i); dragonfire shields lose their charges if not kept | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:218 |
| U11 | rule of thumb above level 20, which the page itself calls loose | Items Kept on Death (rev 15368833, 2026-10-08) | wiki/Items_Kept_on_Death.wiki.txt:32 |
| U12 | a locked item never loses its lock; runes in a locked pouch are still lost | Trouver parchment (rev 15257360, 2026-07-08) | wiki/Trouver_parchment.wiki.txt:37 |
| I1 | Fire cape: 150,000 to repair | Fire cape (rev 15363180, 2026-10-03) | wiki/Fire_cape.wiki.txt:54 |
| I2 | Fighter torso above level 20: gone unless locked | Fighter torso (rev 15366125, 2026-10-05) | wiki/Fighter_torso.wiki.txt:74 |
| I3 | Infernal cape above level 20: gone unless locked | Infernal cape (rev 15359317, 2026-10-01) | wiki/Infernal_cape.wiki.txt:80 |
| I4 | Dragon defender: 240,000 to repair | Dragon defender (rev 15363213, 2026-10-03) | wiki/Dragon_defender.wiki.txt:56 |
| I5 | Avernic defender: 600,000 to repair | Avernic defender (rev 15365476, 2026-10-05) | wiki/Avernic_defender.wiki.txt:50 |
| I6 | Ava's assembler: 240,000 to repair | Ava's assembler (rev 15357218, 2026-09-28) | wiki/Ava_s_assembler.wiki.txt:171 |
| I7 | Barrows gloves: 130,000 at the chest | Barrows gloves (rev 15322401, 2026-08-27) | wiki/Barrows_gloves.wiki.txt:21 |
| I8 | Barrows gloves turn into coins on a PvP death | Barrows gloves (rev 15322401, 2026-08-27) | wiki/Barrows_gloves.wiki.txt:31 |
| I9 | Rune gloves: 6,500 to buy, turn into coins | Rune gloves (rev 15213298, 2026-05-20) | wiki/Rune_gloves.wiki.txt:23 |
| I10 | Ring of shadows: turns into coins; a new one costs 75,000 | Ring of shadows (rev 15278103, 2026-07-28) | wiki/Ring_of_shadows.wiki.txt:38 |
| I11 | Slayer helmet: becomes a black mask for the killer | Slayer helmet (rev 15364980, 2026-10-05) | wiki/Slayer_helmet.wiki.txt:34 |
| I12 | Black mask (i): loses the imbue, which is refunded | Black mask (i) (rev 15345633, 2026-09-16) | wiki/Black_mask_i_.wiki.txt:200 |
| I13 | Berserker ring (i): loses the imbue on a player kill when not kept | Berserker ring (i) (rev 15345632, 2026-09-16) | wiki/Berserker_ring_i_.wiki.txt:33 |
| I14 | Ring of suffering (i): the same | Ring of suffering (i) (rev 15361260, 2026-10-03) | wiki/Ring_of_suffering_i_.wiki.txt:102 |
| I15 | Magic shortbow (i): a plain bow drops for the killer | Magic shortbow (i) (rev 15200994, 2026-04-28) | wiki/Magic_shortbow_i_.wiki.txt:25 |
| I16 | Ring of wealth (i): the imbue is lost on any death, kept or not | Ring of wealth (i) (rev 15367107, 2026-10-06) | wiki/Ring_of_wealth_i_.wiki.txt:73 |
| I17 | Salve amulet(ei): always kept on a PvP death in the Wilderness | Salve amulet(ei) (rev 15365051, 2026-10-05) | wiki/Salve_amulet_ei_.wiki.txt:34 |
| I18 | crystal equipment: the killer gets the seed | Crystal equipment (rev 15355197, 2026-09-24) | wiki/Crystal_equipment.wiki.txt:5 |
| I19 | Toxic blowpipe: charges stay when it is kept, drop when it is not | Toxic blowpipe (rev 15371539, 2026-10-12) | wiki/Toxic_blowpipe.wiki.txt:44 |
| I20 | revenant ether is always lost on a death in the Wilderness | Revenant ether (rev 15188549, 2026-04-22) | wiki/Revenant_ether.wiki.txt:24 |
| I21 | Viggora's chainmace: ether lost also when the weapon is kept (the same sentence on the five other pages) | Viggora's chainmace (rev 15371540, 2026-10-12) | wiki/Viggora_s_chainmace.wiki.txt:87 |
| I22 | Bracelet of ethereum: always lost | Bracelet of ethereum (rev 15203651, 2026-04-29) | wiki/Bracelet_of_ethereum.wiki.txt:41 |
| I23 | Looting bag: always lost on a player kill, and the killer gets its contents | Looting bag (rev 15366381, 2026-10-05) | wiki/Looting_bag.wiki.txt:57 |
| I24 | Looting bag on a PvM death: destroyed, contents to the grave | Looting bag (rev 15366381, 2026-10-05) | wiki/Looting_bag.wiki.txt:61 |
| I25 | Rune pouch: lost on a PvP death unless locked | Rune pouch (rev 15359152, 2026-09-30) | wiki/Rune_pouch.wiki.txt:36 |
| I26 | Divine rune pouch: the same | Divine rune pouch (rev 15359154, 2026-09-30) | wiki/Divine_rune_pouch.wiki.txt:34 |
| I27 | Ava's accumulator: to the grave when not kept; bought again from Ava | Ava's accumulator (rev 15357217, 2026-09-28) | wiki/Ava_s_accumulator.wiki.txt:33 |
| I28 | god books: returned by Jossik; Perdu sells them for 12,000 | God book (rev 15358560, 2026-09-29) | wiki/God_book.wiki.txt:10 |
| I29 | god capes: a new one at the statue; Perdu sells them for 23,000 | God capes (rev 15369476, 2026-10-09) | wiki/God_capes.wiki.txt:29 |
| I30 | Perdu's Lost Property list and its prices (the table follows) | Perdu (rev 15367239, 2026-10-06) | wiki/Perdu.wiki.txt:20 |
| I31 | Dragonfire ward: uncharged when dropped on death | Dragonfire ward (rev 15365533, 2026-10-05) | wiki/Dragonfire_ward.wiki.txt:125 |
| I32 | Ancient sceptre: an ancient staff for the killer unless locked | Ancient sceptre (rev 15338578, 2026-09-10) | wiki/Ancient_sceptre.wiki.txt:61 |
| I33 | Dizana's quiver above level 20: destroyed unless locked | Dizana's quiver (rev 15357677, 2026-09-28) | wiki/Dizana_s_quiver.wiki.txt:141 |
| L1 | the whole Wilderness is a PvP area but four places, among them the lairs of the Corporeal Beast and the King Black Dragon | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:25 |
| L2 | Callisto, Venenatis, Vet'ion: level 35 to 40 | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:480 |
| L3 | Artio, Spindel, Calvar'ion: level 21 to 29 | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:482 |
| L4 | Crazy Archaeologist 23, Chaos Fanatic 42, Chaos Elemental 50 and up, Scorpia 53 to 55 | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:486 |
| L5 | King Black Dragon: not in the Wilderness, reached through it | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:488 |
| L6 | the lever stands in level 42 Wilderness; the lair is outside it | King Black Dragon Lair (rev 15361306, 2026-10-03) | wiki/King_Black_Dragon_Lair.wiki.txt:16 |
| L7 | Corporeal Beast: the lair is outside the Wilderness and a games necklace leads into it | Corporeal Beast's Lair (rev 15364333, 2026-10-04) | wiki/Corporeal_Beast_s_Lair.wiki.txt:19 |
| L8 | singles-plus: the lairs of Artio, Calvar'ion and Spindel | Singles-plus combat (rev 15000253, 2025-10-07) | wiki/Singles_plus_combat.wiki.txt:3 |
| L9 | the fee of the six boss lairs, and when it is lost | Escape Caves (rev 14924219, 2025-06-22) | wiki/Escape_Caves.wiki.txt:16 |
| L10 | Krystilia: only kills in the Wilderness count; her task table has a column of Wilderness levels | Krystilia (rev 15372066, 2026-10-13) | wiki/Krystilia.wiki.txt:28 |
| L11 | the Wilderness Slayer Cave spans level 17 to 32 | Wilderness Slayer Cave (rev 15351480, 2026-09-20) | wiki/Wilderness_Slayer_Cave.wiki.txt:17 |
| L12 | teleports stop at level 20, a few at level 30 | Wilderness (rev 15366929, 2026-10-06) | wiki/Wilderness.wiki.txt:165 |
| B1 | the section "Wilderness bosses" of the page Boss and its sentence about the King Black Dragon | Boss (saved copy, progress-research-7k2/boss.wiki) | gearscape-saved-2a/progress-research-7k2/boss.wiki:280 |
| G1 | Artio: the note above the setups | Artio/Strategies (saved copy of 2026-10-12) | out/pages/Artio_Strategies.wiki.txt:37 |
| G2 | Artio: the footnote on crystal armour | Artio/Strategies (saved copy of 2026-10-12) | out/pages/Artio_Strategies.wiki.txt:48 |
| G3 | Calvar'ion: Fighter torso and Infernal cape are lost for good unless locked | Calvar'ion/Strategies (saved copy of 2026-10-09) | out/pages/Calvar_ion_Strategies.wiki.txt:3 |
| G4 | Calvar'ion: what a low-risk setup is | Calvar'ion/Strategies (saved copy of 2026-10-09) | out/pages/Calvar_ion_Strategies.wiki.txt:48 |
| G5 | Calvar'ion: some table rows are written to be the kept items | Calvar'ion/Strategies (saved copy of 2026-10-09) | out/pages/Calvar_ion_Strategies.wiki.txt:52 |
| G6 | Calvar'ion and Vet'ion: the footnote on items that need a Trouver parchment | Calvar'ion/Strategies (saved copy of 2026-10-09) | out/pages/Calvar_ion_Strategies.wiki.txt:67 |
| G7 | Venenatis: which four items to keep | Venenatis/Strategies (saved copy of 2026-10-12) | out/pages/Venenatis_Strategies.wiki.txt:61 |
| G8 | Venenatis: the footnote on revenant ether | Venenatis/Strategies (saved copy of 2026-10-12) | out/pages/Venenatis_Strategies.wiki.txt:241 |
| G9 | Vet'ion: three strong items, cheap items otherwise | Vet'ion/Strategies (saved copy of 2026-08-20) | out/pages/Vet_ion_Strategies.wiki.txt:108 |
| G10 | Callisto: three to four items | Callisto/Strategies (saved copy of 2026-10-08) | out/pages/Callisto_Strategies.wiki.txt:27 |
| G11 | Chaos Elemental: up to three valuable items | Chaos Elemental/Strategies (saved copy of 2026-08-30) | out/pages/Chaos_Elemental_Strategies.wiki.txt:45 |
| G12 | King Black Dragon: what is kept on the way to the lair | King Black Dragon/Strategies (saved copy of 2026-10-12) | out/pages/King_Black_Dragon_Strategies.wiki.txt:101 |
| G13 | King Black Dragon: a death in the lair sends items to a gravestone outside the lever | King Black Dragon/Strategies (saved copy of 2026-10-12) | out/pages/King_Black_Dragon_Strategies.wiki.txt:96 |
| G14 | Corporeal Beast: the cave is not part of the Wilderness | Corporeal Beast/Strategies (saved copy of 2026-09-24) | out/pages/Corporeal_Beast_Strategies.wiki.txt:24 |
| G15 | Slayer training, Wilderness tab: four strong items, the rest cheap | Slayer training (saved copy of 2026-10-12) | out/pages/Slayer_training.wiki.txt:692 |
| G16 | King Black Dragon: a player killer can use a bug to take the items in a gravestone (added by the plan's task 4 for `RISK_PVM_DEATH`, its review finding 12; `scripts/evidence.mjs` predates it) | King Black Dragon/Strategies (saved copy of 2026-10-12) | out/pages/King_Black_Dragon_Strategies.wiki.txt:99 |

## Appendix E. Requests, files and how to run the scripts

**Requests sent on 2026-10-13**, all to `https://oldschool.runescape.wiki/api.php`, one after the other, with the User-Agent `GearScape/2.0 (OSRS account helper; dev)`:

| # | Request | Answer | Saved as |
| --- | --- | --- | --- |
| 1 | Wikitext of 9 titles: Death, Items Kept on Death, Protect Item, Skull (status), Grave, Trouver parchment, Looting bag, Rune pouch, Wilderness | 166 kB | `wiki/req1.json` |
| 2 | Wikitext of 25 titles on locked, broken and mangled items, the Wilderness weapons, imbued items, Krystilia and the lairs | 331 kB | `wiki/req2.json` |
| 3 to 6 | `bucket('infobox_item').select('page_name','item_name','item_id','value','high_alchemy_value','tradeable').limit(5000).offset(N).run()` for N = 0, 5000, 10000, 15000 | 2.26 MB, 16,900 rows | `wiki/req3-bucket.json`, `wiki/req-bucket-5000.json`, `-10000.json`, `-15000.json` |
| 7 | Wikitext of 24 titles on stacks, the lairs, Perdu and common untradeable items | 238 kB | `wiki/req7.json` |
| 8 | Wikitext of 30 titles on further untradeable items | 198 kB | `wiki/req8.json` |

No request was sent to `sync.runescape.wiki`, nothing under a `.runelite` folder was read, and no real account data was used. Nothing in the repository was created, changed or deleted.

**Files.**

| Path | What it is |
| --- | --- |
| `wiki/<Page>.wiki.txt` | The wikitext of one fetched page; its first line names the page, the revision id and the time of the revision. 83 pages. |
| `wiki/item-values.json` | Item id to `value` and `tradeable`, made from the four bucket answers. |
| `out/pages/` | Copies of strategy pages of the saved data of stage 2a, for reading. |
| `scripts/harness.mjs` | Loads the saved data through the repository's own loaders and builds the context the engines build. |
| `scripts/death-table.mjs` | The curated table of section 7.2 as the simulation uses it; reads the tables of "(broken)" and "Perdu" from the saved wikitext. |
| `scripts/sim-lib.mjs` | The two numbers of section 5.2 and the candidates of every slot, read from the repository's `selectSlots`. |
| `scripts/rules.mjs` | The rules S, B, C and R. `ruleRecommended` is the rule of section 5.6 for the worn slots and the special-attack weapons. |
| `scripts/d-sim.mjs` | The tables of Appendices B and C. |
| `scripts/b-activities.mjs`, `b-table.mjs` | Appendix A. |
| `scripts/c-scan.mjs`, `c-variants.mjs`, `c-counts.mjs`, `c-loadouts.mjs`, `c-inv.mjs` | The counts of section 4 and of section 7.5. |
| `scripts/f-default.mjs` | Appendix C.9. |
| `scripts/evidence.mjs` | Appendix D. |
| `scripts/fix-body.mjs` to `fix-body-4.mjs`, `build-doc.mjs` | Corrections to the written text after its figures were checked against the outputs, and the assembly of this document from `parts/body.md` and `out/`. |

**To run them:** `node scripts/<name>.mjs` from this folder, with Node 24. The scripts import the repository at `E:/Koding/gearscape-electron` and the saved data at `E:/Koding/gearscape-saved-2a` by absolute path (`scripts/harness.mjs`, first lines) and write nothing but what is redirected to a file. `d-sim.mjs` takes `--k`, `--limit`, `--cap`, `--budget`, `--banks`, `--only`, `--all` and `--md`.

**What the simulation is not.** It is not the implementation: it lists the candidates of a slot by marking picks unusable and walking again, where the implementation adds a veto to the walk (section 7.8). It leaves the ammunition slot out. It prices with one saved set of prices. It does not run on a real bank.

## Appendix F. Changes after the review of the built work (2026-10-15)

A review of the code after the plan's task 9 found thirteen faults; the plan's section 10.2 says what became of each. Where this appendix differs from sections 5 to 7, it wins. Every sentence is in the reason catalogue (`src/shared/setup/reasons.js`); the forms below are its own words.

**F.1 What an inventory carries (§7.5, ruling 8).** `risk` of an inventory is about what "From my bank" draws: every cell the bank fills, as the item it is drawn as (what stands in for it or what a placeholder names, else another dose or version the bank fills it with, else the wiki's item), price × the cell's `held`. A special-attack weapon the setup carries is left out, also where it stands in for a cell and also in an inventory shown below the setup (`otherInventories(…, { carried })`). `RISK_INV_ITEM` is said of each item drawn over the limit. `RISK_INV_TOTAL` stands only where an item drawn has a price.

**F.2 The switch (ruling 4, D15).** "Wilderness risk mode" is drawn only where something was picked: `why` null, `'off'` or `'noPrices'`; not for an example loadout or a bank that is not known, where flipping it changed nothing on screen and still took the rule from the boss's tables.

**F.3 Empty slots and required slots (§5.6 step 7, §6.2).** `RISK_BUY` prices a group by the item it is shown by. `RISK_BUY_UNLOCKED` (WIKI): "The wiki's choices for this slot that cost {limit} gp or less to get again where you have unlocked them, from Perdu's Lost Property shop or as a new one: {items}.", for choices that cannot be traded and that the death table prices at the limit or less (`perdu`, `rebuy`), the prices written as the wiki gives them. `RISK_REQUIRED_BUY` (ESTIMATE): "Of what this setup needs in this slot, these cost {limit} gp or less: {items}.", on a slot a row of required items locks, worn over the limit and not kept, naming the row's entries for the slot that can be bought for the limit or less.

**F.4 A death to a revenant (§2.4, D8).** On a Krystilia task whose activity carries the category Revenants, `RISK_REVENANT_DEATH` (WIKI) stands where a boss has `RISK_PVM_DEATH`: "If a revenant kills you in the Revenant Caves: the wiki says that death counts as a kill by another player even when no player fought you, so what you do not keep is lost as it would be to a player."

**F.5 The weapon that is not kept (§5.6 step 13).** Unchanged with something kept: it is worn whatever it costs. (With nothing kept see F.11.) Where it is worn over the limit and not kept, `RISK_WEAPON_UNKEPT` also names the weapon GearScape would pick if the weapon too had to cost the limit or less (the walk of step 3 with every copy over the limit passed over): "… Of the weapons found in your synced bank that this setup can use and that cost {limit} gp or less to lose, GearScape would pick {cheaper} (about {cheaperGp} gp)." The project lead ruled on the plan's Q4 (section 11, row 14): with something kept the weapon is never swapped for that one; with nothing kept see F.11, where `cheaperWeapon()` is not asked.

**F.6 Ammunition (§5.6 step 9, the plan's D20).** What a weapon fires is in no figure; since F.12 it is held to the limit for a stack of 100. `RISK_AMMO` also prices 100 pieces and, where 100 cost more than the limit, names the listed ammunition of the kind the weapon fires of which 100 cost the limit or less: "… and what you carry of it is at risk: {stack} of them cost about {stackGp} gp. The wiki's choices for this slot of which {stack} cost {limit} gp or less: {cheaper}." The pick itself is held to the limit since the ruling on the plan's Q5 (F.12).

**F.7 What is always lost (§2.3).** An item of the death table's `alwaysLost` that is no weapon and no rune pouch (the Bracelet of ethereum, I22) is lost on every death: the game never keeps it, so it takes no kept place (`keptOf()`), its loss is in the figure, it is never a keeper, and its pick says `RISK_ALWAYS_LOST` (WIKI warn): "The wiki says {item} is always lost when you die, so the game never keeps it, also where it would be one of your most valuable items." A revenant weapon keeps `RISK_ETHER`: only its ether is always lost.

**F.8 Fills under the limit (§5.6 step 7, §6.4).** A slot that is no keeper's is filled under the limit only with an item that is below zero in neither of the first two bonuses the class compares (d'hide chaps lower the magic attack of a magic setup, a Proselyte sallet the ranged attack of a ranged one). Such an item is named among what was passed over, behind what costs too much to lose: `SKIP_RISK_LOWERS` (RULE): "{item}: it lowers your {metric} ({value}). GearScape fills no slot of a Wilderness setup under your limit with an item that lowers what the setup is worn for." `FILL_STAT` with `limit` carries the class it was read for (`cls`). With the mid bank, Callisto "Magic" now leaves the head and the legs empty (Appendix B listed the Proselyte sallet and the Black d'hide chaps), and the Magic shortbow (i) table of S4 keeps the Amulet of fury in the place the Helm of Neitiznot had, its head empty.

**F.9 Without prices (D28).** What the setup wears and the death table alone says is lost for good is named: `RISK_GONE_WORN` with `figure: false`, "{items}: the wiki says it is lost for good when a player kills you above level 20 Wilderness and it is not among the items kept, unless it is locked with a Trouver parchment."

**F.10 Wordings (§6).** `RISK_GONE_WORN` and `RISK_SPECIAL_LEFT` have forms for one item. `RISK_TOTAL` of 0 gp: "If another player kills you, nothing is lost at GearScape's prices: the {kept} most valuable items are kept, and the rest of what you wear and carry here costs 0 gp to lose." (and the forms for 1 and 0 kept). `RISK_KEPT_FREE` says "also" only where an item is meant to be kept. `RISK_LOSS_UNKNOWN` has a form for a row of Recommended, without "Not counted". An item of unknown loss that can be traded and has no price (`traded`) is said to have no price, not to be untradeable (`RISK_LOSS_UNKNOWN`, `SKIP_RISK_UNKNOWN`, `RISK_INV_ITEM`); `RISK_SPECIAL_LEFT` of the cause `unknown` says "GearScape has no price for it, no wiki rule … and no value …". The help text of the limit: "While Wilderness risk mode is on, a Wilderness setup wears nothing that costs more than this to lose, unless it is one of the items kept, the weapon, or an item a Slayer task requires that has nothing found under this limit to stand in for it. Lower it to risk less. GearScape then also leaves out what the wiki says is lost for good."

**F.11 The weapon with nothing kept (§5.6 steps 3 and 13; section 11, row 14; the stage 3b part 1 plan, D1).** At K = 0, and only there, the weapon walk holds the weapon to the limit like any other slot. (a) The listed weapons found are walked as §8.3 walks them, by today's conditions, the label's hint and the rules of a weapon row, every copy over the limit passed over with `SKIP_RISK_LIMIT` behind every reason of today; the first left is the pick, with its reason of today. (b) Where every listed weapon found costs more than the limit, the one that costs least to lose (on a tie the higher wiki rank, then the order of the list) is worn with `RISK_WEAPON_UNKEPT` of the role `cheapest` (RULE warn): "Nothing is kept with this setting, and no weapon of the wiki's list for this setup that was found in your synced bank costs {limit} gp or less to lose, so GearScape picks the one that costs least: {item}. About {gp} gp of the figure is the weapon." (c) Where no listed weapon is found, the fill among what is cheap; where nothing is cheap, the fill among what is wearable as before, with `RISK_WEAPON_UNKEPT` without a role. Under a weapon row of the table of required items, the row's cheap found entry comes first (D26 of the plan). `cheaperWeapon()` is not asked at K = 0. `RISK_MODE` of the form for 0: "Picked for risk: nothing is kept with this setting, so everything you wear{, apart from {required}, which this setup needs,} costs {limit} gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does. Ammunition is picked so that 100 of it cost {limit} gp or less where such is found." With the mid bank at Vet'ion the weapon at kept 0 is the Dragon dagger(p++) (no weapon of the list is found), at Callisto "Magic" the Trident of the Seas (the one listed found, over the limit, of the role `cheapest`). Whether a fill under the limit should be worn before a listed weapon over it is the stage 3b part 1 plan's Q1; until answered, it is not.

**F.12 Ammunition under the rule (§5.6 step 9; section 11, row 15; the stage 3b part 1 plan, D2).** Wherever the rule runs, the ammunition a weapon fires is walked as §8.3 step 7 walks it with one more veto: a copy of which 100 cost more than the limit at its price, or that has no price, is passed over with `SKIP_RISK_AMMO`. The first listed copy found of the kind the weapon fires that is left is the pick; where every listed one found is passed over, the priced one whose 100 cost least (on a tie the wiki's order) with `RISK_AMMO` of the form `over`, which adds " No ammunition of the wiki's list for this setup that was found in your synced bank costs {limit} gp or less for {stack}, so GearScape picks the one that costs least." behind today's sentence (`over` and `cheaper` may stand together); where none found has a price, today's pick with `RISK_AMMO_NO_PRICE`. A fill of ammunition (no listed one of the kind found) is held to the same veto. The weapon is chosen first and decides the kind. The forms of `RISK_MODE` for 1, 3 and 4 add the sentence about ammunition of F.11, and the help text of the limit reads: "While Wilderness risk mode is on, a Wilderness setup wears nothing that costs more than this to lose and brings no ammunition of which 100 cost more, unless it is one of the items kept, the weapon while at least one item is kept, or something this setup needs that has nothing found under this limit to stand in for it. Lower it to risk less. GearScape then also leaves out what the wiki says is lost for good." The dry run's own check gains `weaponOverLimit` and `ammoOverLimit`.

**F.13 Which tasks are Wilderness tasks (§3.3; section 11, row 11; the stage 3b part 1 plan, D3).** A Slayer task is a Wilderness activity when its master is Krystilia or its location names the Wilderness (the pattern of Getting there, now `namesWilderness()` of `slayer/taskName.js`). `WILDERNESS_TASK` gains a form for a task whose master is not hers or not known (ACCOUNT warn): "This task is for {location}, so it must be done in the Wilderness." Getting there's fold of the places outside the Wilderness names no master where the sync names none. The help text of the kept setting: "Used for Wilderness bosses, and for Slayer tasks from Krystilia or for a place in the Wilderness."
