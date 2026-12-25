// What the Grand Exchange treats differently from other items, by item id.

// The items it takes no sell tax for. Facts of the game, held to two
// sources: the OSRS Wiki's page on the Grand Exchange (revision of 14 December 2026) and Jagex's posts
// on the tax (9 December 2021 for the bond and the tools, 29 May 2025 for the food, energy potions,
// teleport tablets and early ammunition, of which Jagex names the groups and the Wiki the items).
// A new or changed exemption has to be added here; an item that is missing is taxed, so a profit is
// then told too low, never too high.
export const TAX_EXEMPT_IDS = Object.freeze([
  13190, // Old school bond
  3008, 3010, 3012, 3014, // Energy potion (4) to (1)
  882, 884, 886, 806, 807, 808, 558, // bronze, iron and steel arrows and darts, Mind rune
  365, 2309, 1891, 2140, 2142, 347, 379, 355, 2327, 351, 329, 315, 361, // Bass, Bread, Cake, Cooked chicken and meat, Herring, Lobster, Mackerel, Meat pie, Pike, Salmon, Shrimps, Tuna
  8007, 8008, 8009, 8010, 8011, 8013, 28790, 28824, // teleport tablets: Varrock, Lumbridge, Falador, Camelot, Ardougne, house, Kourend castle, Civitas illa Fortis
  3853, 2552, // Games necklace(8), Ring of dueling(8)
  1755, 5325, 1785, 2347, 1733, 233, 5341, 8794, 5329, 5343, 1735, 952, 5331, // Chisel, Gardening trowel, Glassblowing pipe, Hammer, Needle, Pestle and mortar, Rake, Saw, Secateurs, Seed dibber, Shears, Spade, Watering can
]);

const EXEMPT = new Set(TAX_EXEMPT_IDS);

export const isTaxExempt = (id) => EXEMPT.has(id);

// The items that cannot simply be sold on: a bond that is bought on the Grand Exchange becomes
// untradeable, and making it tradeable again costs 10% of its price (OSRS Wiki, Old school bond, read
// 25 December 2026). Its two prices look like a flip and are none.
const NOT_RESOLD = new Set([13190]);

export const canResell = (id) => !NOT_RESOLD.has(id);
