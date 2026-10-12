// Prices in GP millions (approximate GE mid-price)
// tier: 1=entry, 2=budget, 3=mid, 4=high, 5=bis
// unlock: items that cannot be bought (must be earned in-game)
export const ITEM_PRICES = {

  // ── MELEE WEAPONS ────────────────────────────────────────────────────────
  'Scythe of vitur':         { gp: 900,  slot: 'weapon', styles: ['melee'], tier: 5, req: { attack: 75, strength: 75 } },
  "Osmumten's Fang":         { gp: 60,   slot: 'weapon', styles: ['melee'], tier: 4, req: { attack: 70 } },
  'Ghrazi Rapier':           { gp: 65,   slot: 'weapon', styles: ['melee'], tier: 4, req: { attack: 70 } },
  'Abyssal Tentacle':        { gp: 6,    slot: 'weapon', styles: ['melee'], tier: 3, req: { attack: 75, slayer: 87 } },
  'Abyssal Whip':            { gp: 3,    slot: 'weapon', styles: ['melee'], tier: 3, req: { attack: 70 } },
  'Leaf-bladed Battleaxe':   { gp: 0.2,  slot: 'weapon', styles: ['melee'], tier: 2, req: { attack: 65, slayer: 55 } },
  'Dragon Scimitar':         { gp: 0.07, slot: 'weapon', styles: ['melee'], tier: 2, req: { attack: 60 } },
  'Rune Scimitar':           { gp: 0.015,slot: 'weapon', styles: ['melee'], tier: 1, req: { attack: 40 } },
  "Inquisitor's Mace":       { gp: 6,    slot: 'weapon', styles: ['melee'], tier: 4, req: { attack: 75, strength: 70 } },
  'Dragon Warhammer':        { gp: 50,   slot: 'weapon', styles: ['melee'], tier: 4, req: { attack: 60, strength: 60 } },
  'Bandos Godsword':         { gp: 35,   slot: 'weapon', styles: ['melee'], tier: 3, req: { attack: 75 } },
  'Zamorakian Hasta':        { gp: 3,    slot: 'weapon', styles: ['melee'], tier: 3, req: { attack: 70 } },
  'Arclight':                { gp: 5,    slot: 'weapon', styles: ['melee'], tier: 3, req: { attack: 75 } },

  // ── SHIELDS / OFFHAND ────────────────────────────────────────────────────
  'Avernic Defender':        { gp: 80,   slot: 'shield', styles: ['melee'], tier: 5, req: { defence: 70 } },
  'Dragon Defender':         { gp: 0.1,  slot: 'shield', styles: ['melee'], tier: 3, req: { defence: 60 } },
  'Rune Defender':           { gp: 0.03, slot: 'shield', styles: ['melee'], tier: 2, req: { defence: 50 } },
  'Dragon Sq Shield':        { gp: 0.3,  slot: 'shield', styles: ['melee'], tier: 2, req: { defence: 60 } },
  'Anti-dragon Shield':      { gp: 0.01, slot: 'shield', styles: ['melee','ranged','magic'], tier: 1, req: {} },
  'Dragonfire Shield':       { gp: 5,    slot: 'shield', styles: ['melee','ranged'], tier: 3, req: { defence: 75 } },
  'Crystal Shield':          { gp: 3,    slot: 'shield', styles: ['ranged'], tier: 3, req: { defence: 70 } },
  'Twisted Buckler':         { gp: 60,   slot: 'shield', styles: ['ranged'], tier: 5, req: { defence: 75, ranged: 75 } },
  'Arcane Spirit Shield':    { gp: 70,   slot: 'shield', styles: ['magic'], tier: 4, req: { defence: 75, prayer: 65 } },

  // ── MELEE HELMS ──────────────────────────────────────────────────────────
  'Torva Full Helm':          { gp: 150,  slot: 'head', styles: ['melee'], tier: 5, req: { defence: 80 } },
  'Oathplate helm':           { gp: 88,   slot: 'head', styles: ['melee'], tier: 5, req: { defence: 75 } },
  "Inquisitor's Great Helm":  { gp: 70,   slot: 'head', styles: ['melee'], tier: 4, req: { defence: 30, strength: 30 } },
  // Neitiznot Faceguard: price derived from Basilisk Jaw + Helm of Neitiznot via composite resolver.
  // gp is a rough fallback only used when the API is entirely unavailable.
  'Neitiznot Faceguard':     { gp: 5,    slot: 'head', styles: ['melee'], tier: 4, req: { defence: 70 } },
  'Helm of Neitiznot':       { gp: 0.05, slot: 'head', styles: ['melee'], tier: 3, req: { defence: 55 } },
  'Berserker Helm':          { gp: 0.08, slot: 'head', styles: ['melee'], tier: 2, req: { strength: 45, defence: 45 } },
  'Rune Full Helm':          { gp: 0.02, slot: 'head', styles: ['melee'], tier: 1, req: { defence: 40 } },
  'Slayer Helm (i)':         { gp: 0,    slot: 'head', styles: ['melee','ranged','magic'], tier: 4, req: { slayer: 1 }, unlock: 'NMZ Imbue' },
  'Serpentine Helm':         { gp: 12,   slot: 'head', styles: ['melee'], tier: 4, req: { defence: 75 } },

  // ── MELEE BODIES ─────────────────────────────────────────────────────────
  'Torva Platebody':          { gp: 200,  slot: 'body', styles: ['melee'], tier: 5, req: { defence: 80 } },
  'Oathplate chest':          { gp: 89,   slot: 'body', styles: ['melee'], tier: 5, req: { defence: 75 } },
  "Inquisitor's Hauberk":     { gp: 115,  slot: 'body', styles: ['melee'], tier: 4, req: { defence: 30, strength: 30 } },
  'Bandos Chestplate':        { gp: 40,   slot: 'body', styles: ['melee'], tier: 4, req: { defence: 65 } },
  'Fighter Torso':           { gp: 0,    slot: 'body', styles: ['melee'], tier: 3, req: { defence: 40 }, unlock: 'Barbarian Assault' },
  'Obsidian Platebody':      { gp: 0.5,  slot: 'body', styles: ['melee'], tier: 3, req: { defence: 60 } },
  'Rune Platebody':          { gp: 0.04, slot: 'body', styles: ['melee'], tier: 1, req: { defence: 40 } },

  // ── MELEE LEGS ───────────────────────────────────────────────────────────
  'Torva Platelegs':           { gp: 200,  slot: 'legs', styles: ['melee'], tier: 5, req: { defence: 80 } },
  'Oathplate legs':            { gp: 90,   slot: 'legs', styles: ['melee'], tier: 5, req: { defence: 75 } },
  "Inquisitor's Plateskirt":   { gp: 106,  slot: 'legs', styles: ['melee'], tier: 4, req: { defence: 30, strength: 30 } },
  'Bandos Tassets':            { gp: 40,   slot: 'legs', styles: ['melee'], tier: 4, req: { defence: 65 } },
  'Obsidian Platelegs':      { gp: 0.3,  slot: 'legs', styles: ['melee'], tier: 3, req: { defence: 60 } },
  'Rune Platelegs':          { gp: 0.03, slot: 'legs', styles: ['melee'], tier: 1, req: { defence: 40 } },

  // ── MELEE BOOTS ──────────────────────────────────────────────────────────
  'Primordial Boots':        { gp: 25,   slot: 'feet', styles: ['melee'], tier: 5, req: { defence: 75 } },
  'Dragon Boots':            { gp: 0.3,  slot: 'feet', styles: ['melee'], tier: 3, req: { defence: 60 } },
  'Rune Boots':              { gp: 0.04, slot: 'feet', styles: ['melee'], tier: 2, req: { defence: 40 } },
  'Climbing Boots':          { gp: 0.01, slot: 'feet', styles: ['melee'], tier: 1, req: {} },

  // ── MELEE GLOVES ─────────────────────────────────────────────────────────
  'Ferocious Gloves':        { gp: 13,   slot: 'hands', styles: ['melee'], tier: 5, req: { defence: 80, attack: 80, strength: 80, hitpoints: 80 } },
  'Barrows Gloves':          { gp: 0,    slot: 'hands', styles: ['melee','ranged','magic'], tier: 4, req: {}, unlock: 'Recipe for Disaster' },
  'Dragon Gloves':           { gp: 0.05, slot: 'hands', styles: ['melee'], tier: 3, req: {} },
  'Rune Gloves':             { gp: 0.03, slot: 'hands', styles: ['melee'], tier: 2, req: {} },

  // ── NECKS ────────────────────────────────────────────────────────────────
  'Amulet of Torture':       { gp: 55,   slot: 'neck', styles: ['melee'], tier: 5, req: {} },
  'Amulet of Fury':          { gp: 3,    slot: 'neck', styles: ['melee','ranged','magic'], tier: 4, req: {} },
  'Amulet of Glory':         { gp: 0.05, slot: 'neck', styles: ['melee'], tier: 3, req: {} },
  'Necklace of Anguish':     { gp: 25,   slot: 'neck', styles: ['ranged'], tier: 5, req: {} },
  'Occult Necklace':         { gp: 1.5,  slot: 'neck', styles: ['magic'], tier: 5, req: {} },

  // ── MELEE CAPES ──────────────────────────────────────────────────────────
  'Infernal Cape':           { gp: 0,    slot: 'cape', styles: ['melee'], tier: 5, req: {}, unlock: 'Inferno' },
  'Fire Cape':               { gp: 0,    slot: 'cape', styles: ['melee'], tier: 4, req: {}, unlock: 'TzTok-Jad' },
  'Mythical Cape':           { gp: 0.15, slot: 'cape', styles: ['melee'], tier: 3, req: { defence: 75 } },
  'Obby Cape':               { gp: 0.08, slot: 'cape', styles: ['melee'], tier: 2, req: {} },

  // ── MELEE RINGS ──────────────────────────────────────────────────────────
  'Ultor Ring':              { gp: 120,  slot: 'ring', styles: ['melee'], tier: 5, req: {} },
  'Berserker Ring (i)':      { gp: 7,    slot: 'ring', styles: ['melee'], tier: 4, req: {} },
  'Ring of Suffering (i)':   { gp: 20,   slot: 'ring', styles: ['melee'], tier: 4, req: {} },
  'Berserker Ring':          { gp: 4,    slot: 'ring', styles: ['melee'], tier: 3, req: {} },
  'Ring of Recoil':          { gp: 0.01, slot: 'ring', styles: ['melee','ranged','magic'], tier: 1, req: {} },

  // ── RANGED WEAPONS ───────────────────────────────────────────────────────
  'Twisted Bow':             { gp: 1700, slot: 'weapon', styles: ['ranged'], tier: 5, req: { ranged: 75 } },
  'Dragon Hunter Crossbow':  { gp: 80,   slot: 'weapon', styles: ['ranged'], tier: 4, req: { ranged: 70 } },
  'Armadyl Crossbow':        { gp: 12,   slot: 'weapon', styles: ['ranged'], tier: 4, req: { ranged: 70 } },
  'Toxic Blowpipe':          { gp: 5,    slot: 'weapon', styles: ['ranged'], tier: 3, req: { ranged: 75 } },
  'Rune Crossbow':           { gp: 0.08, slot: 'weapon', styles: ['ranged'], tier: 2, req: { ranged: 61 } },
  'Magic Shortbow (i)':      { gp: 0.04, slot: 'weapon', styles: ['ranged'], tier: 2, req: { ranged: 50 } },

  // ── RANGED HELMS ─────────────────────────────────────────────────────────
  'Masori Mask (f)':         { gp: 120,  slot: 'head', styles: ['ranged'], tier: 5, req: { ranged: 80, defence: 30 } },
  'Armadyl Helmet':          { gp: 8,    slot: 'head', styles: ['ranged'], tier: 4, req: { ranged: 70, defence: 70 } },
  'Void Ranger Helm':        { gp: 0,    slot: 'head', styles: ['ranged'], tier: 3, req: {}, unlock: 'Void Knight Points' },
  "Karil's Coif":            { gp: 0.4,  slot: 'head', styles: ['ranged'], tier: 2, req: { ranged: 70 } },
  'Black D\'hide Coif':      { gp: 0.01, slot: 'head', styles: ['ranged'], tier: 1, req: { ranged: 40 } },

  // ── RANGED BODIES ────────────────────────────────────────────────────────
  'Masori Body (f)':         { gp: 200,  slot: 'body', styles: ['ranged'], tier: 5, req: { ranged: 80, defence: 30 } },
  'Armadyl Chestplate':      { gp: 40,   slot: 'body', styles: ['ranged'], tier: 4, req: { ranged: 70, defence: 70 } },
  'Elite Void Top':          { gp: 0,    slot: 'body', styles: ['ranged','magic'], tier: 3, req: {}, unlock: 'Void Knight Points' },
  "Karil's Leathertop":      { gp: 2,    slot: 'body', styles: ['ranged'], tier: 3, req: { ranged: 70 } },
  'Black D\'hide Body':      { gp: 0.01, slot: 'body', styles: ['ranged'], tier: 1, req: { ranged: 40, defence: 40 } },

  // ── RANGED LEGS ──────────────────────────────────────────────────────────
  'Masori Chaps (f)':        { gp: 130,  slot: 'legs', styles: ['ranged'], tier: 5, req: { ranged: 80, defence: 30 } },
  'Armadyl Chainskirt':      { gp: 35,   slot: 'legs', styles: ['ranged'], tier: 4, req: { ranged: 70, defence: 70 } },
  'Elite Void Robe':         { gp: 0,    slot: 'legs', styles: ['ranged','magic'], tier: 3, req: {}, unlock: 'Void Knight Points' },
  "Karil's Leatherskirt":    { gp: 0.5,  slot: 'legs', styles: ['ranged'], tier: 2, req: { ranged: 70 } },
  'Black D\'hide Chaps':     { gp: 0.01, slot: 'legs', styles: ['ranged'], tier: 1, req: { ranged: 40 } },

  // ── RANGED BOOTS ─────────────────────────────────────────────────────────
  'Pegasian Boots':          { gp: 20,   slot: 'feet', styles: ['ranged'], tier: 5, req: { ranged: 75 } },
  'Ranger Boots':            { gp: 35,   slot: 'feet', styles: ['ranged'], tier: 4, req: { ranged: 40 } },
  'Snakeskin Boots':         { gp: 0.03, slot: 'feet', styles: ['ranged'], tier: 2, req: { ranged: 30 } },

  // ── RANGED GLOVES ────────────────────────────────────────────────────────
  'Zaryte Vambraces':        { gp: 35,   slot: 'hands', styles: ['ranged'], tier: 5, req: { ranged: 80 } },
  'Barrows Gloves':          { gp: 0,    slot: 'hands', styles: ['melee','ranged','magic'], tier: 4, req: {}, unlock: 'Recipe for Disaster' },
  'Void Knight Gloves':      { gp: 0,    slot: 'hands', styles: ['ranged','magic'], tier: 3, req: {}, unlock: 'Void Knight Points' },
  'Black D\'hide Vambraces': { gp: 0.01, slot: 'hands', styles: ['ranged'], tier: 2, req: { ranged: 70 } },

  // ── RANGED CAPES ─────────────────────────────────────────────────────────
  "Ava's Assembler":         { gp: 1,    slot: 'cape', styles: ['ranged'], tier: 5, req: { ranged: 70 } },
  "Ava's Accumulator":       { gp: 0.1,  slot: 'cape', styles: ['ranged'], tier: 3, req: { ranged: 30 } },

  // ── RANGED RINGS ─────────────────────────────────────────────────────────
  'Venator Ring':            { gp: 200,  slot: 'ring', styles: ['ranged'], tier: 5, req: {} },
  'Archers Ring (i)':        { gp: 7,    slot: 'ring', styles: ['ranged'], tier: 4, req: {} },
  'Brimstone Ring':          { gp: 5,    slot: 'ring', styles: ['ranged','melee','magic'], tier: 3, req: {} },
  'Archers Ring':            { gp: 4,    slot: 'ring', styles: ['ranged'], tier: 3, req: {} },

  // ── MAGIC WEAPONS ────────────────────────────────────────────────────────
  "Tumeken's Shadow":        { gp: 800,  slot: 'weapon', styles: ['magic'], tier: 5, req: { magic: 85 } },
  'Sanguinesti Staff':       { gp: 90,   slot: 'weapon', styles: ['magic'], tier: 4, req: { magic: 82 } },
  'Kodai Wand':              { gp: 60,   slot: 'weapon', styles: ['magic'], tier: 4, req: { magic: 80 } },
  'Trident of the Swamp':    { gp: 5,    slot: 'weapon', styles: ['magic'], tier: 3, req: { magic: 78 } },
  'Trident of the Seas':     { gp: 0.5,  slot: 'weapon', styles: ['magic'], tier: 2, req: { magic: 75 } },
  "Iban's Staff":            { gp: 0.3,  slot: 'weapon', styles: ['magic'], tier: 2, req: { magic: 50 } },
  'Ancient Staff':           { gp: 0.1,  slot: 'weapon', styles: ['magic'], tier: 2, req: { magic: 50 } },
  'Master Wand':             { gp: 2,    slot: 'weapon', styles: ['magic'], tier: 3, req: { magic: 60 } },

  // ── MAGIC HELMS ──────────────────────────────────────────────────────────
  'Ancestral Hat':           { gp: 60,   slot: 'head', styles: ['magic'], tier: 5, req: { magic: 75, defence: 65 } },
  "Ahrim's Hood":            { gp: 0.8,  slot: 'head', styles: ['magic'], tier: 3, req: { magic: 70 } },
  'Void Mage Helm':          { gp: 0,    slot: 'head', styles: ['magic'], tier: 3, req: {}, unlock: 'Void Knight Points' },
  'Mystic Hat':              { gp: 0.1,  slot: 'head', styles: ['magic'], tier: 2, req: { magic: 40 } },

  // ── MAGIC BODIES ─────────────────────────────────────────────────────────
  'Ancestral Robe Top':      { gp: 200,  slot: 'body', styles: ['magic'], tier: 5, req: { magic: 75, defence: 65 } },
  "Ahrim's Robetop":         { gp: 2,    slot: 'body', styles: ['magic'], tier: 3, req: { magic: 70 } },
  'Elite Void Top (magic)':  { gp: 0,    slot: 'body', styles: ['magic'], tier: 3, req: {}, unlock: 'Void Knight Points' },
  'Mystic Robe Top':         { gp: 0.08, slot: 'body', styles: ['magic'], tier: 2, req: { magic: 40 } },

  // ── MAGIC LEGS ───────────────────────────────────────────────────────────
  'Ancestral Robe Bottom':   { gp: 130,  slot: 'legs', styles: ['magic'], tier: 5, req: { magic: 75, defence: 65 } },
  "Ahrim's Robeskirt":       { gp: 1,    slot: 'legs', styles: ['magic'], tier: 3, req: { magic: 70 } },
  'Elite Void Robe (magic)': { gp: 0,    slot: 'legs', styles: ['magic'], tier: 3, req: {}, unlock: 'Void Knight Points' },
  'Mystic Robe Bottom':      { gp: 0.05, slot: 'legs', styles: ['magic'], tier: 2, req: { magic: 40 } },

  // ── MAGIC BOOTS ──────────────────────────────────────────────────────────
  'Eternal Boots':           { gp: 20,   slot: 'feet', styles: ['magic'], tier: 5, req: { magic: 75 } },
  'Infinity Boots':          { gp: 3,    slot: 'feet', styles: ['magic'], tier: 4, req: { magic: 25 } },
  'Mystic Boots':            { gp: 0.05, slot: 'feet', styles: ['magic'], tier: 2, req: { magic: 40 } },

  // ── MAGIC GLOVES ─────────────────────────────────────────────────────────
  'Tormented Bracelet':      { gp: 8,    slot: 'hands', styles: ['magic'], tier: 5, req: { magic: 75 } },
  'Barrows Gloves':          { gp: 0,    slot: 'hands', styles: ['melee','ranged','magic'], tier: 4, req: {}, unlock: 'Recipe for Disaster' },
  'Mystic Gloves':           { gp: 0.03, slot: 'hands', styles: ['magic'], tier: 2, req: { magic: 40 } },

  // ── MAGIC CAPES ──────────────────────────────────────────────────────────
  'Imbued God Cape':         { gp: 0,    slot: 'cape', styles: ['magic'], tier: 5, req: {}, unlock: 'Mage Arena II' },
  'God Cape (i)':            { gp: 0,    slot: 'cape', styles: ['magic'], tier: 4, req: {}, unlock: 'Mage Arena I' },
  'Imbued Saradomin Cape':   { gp: 0,    slot: 'cape', styles: ['magic'], tier: 5, req: {}, unlock: 'Mage Arena II' },
  'Imbued Zamorak Cape':     { gp: 0,    slot: 'cape', styles: ['magic'], tier: 5, req: {}, unlock: 'Mage Arena II' },
  'Imbued Guthix Cape':      { gp: 0,    slot: 'cape', styles: ['magic'], tier: 5, req: {}, unlock: 'Mage Arena II' },

  // ── MAGIC RINGS ──────────────────────────────────────────────────────────
  'Magus Ring':              { gp: 150,  slot: 'ring', styles: ['magic'], tier: 5, req: {} },
  'Seers Ring (i)':          { gp: 2,    slot: 'ring', styles: ['magic'], tier: 3, req: {} },
  'Seers Ring':              { gp: 1,    slot: 'ring', styles: ['magic'], tier: 2, req: {} },
};

// Slot priority for budget allocation — spend more on high-impact slots
export const SLOT_PRIORITY = ['weapon', 'body', 'head', 'legs', 'neck', 'hands', 'feet', 'cape', 'ring', 'shield', 'ammo'];

// Default fallback items when budget is exhausted
export const SLOT_FALLBACKS = {
  melee: {
    head:   'Rune Full Helm',
    body:   'Rune Platebody',
    legs:   'Rune Platelegs',
    hands:  'Rune Gloves',
    feet:   'Dragon Boots',
    neck:   'Amulet of Glory',
    cape:   'Obby Cape',
    ring:   'Berserker Ring',
    shield: 'Rune Defender',
    weapon: 'Abyssal Whip',
  },
  ranged: {
    head:   'Black D\'hide Coif',
    body:   'Black D\'hide Body',
    legs:   'Black D\'hide Chaps',
    hands:  'Black D\'hide Vambraces',
    feet:   'Snakeskin Boots',
    neck:   'Amulet of Fury',
    cape:   "Ava's Accumulator",
    ring:   'Archers Ring',
    shield: 'Anti-dragon Shield',
    weapon: 'Rune Crossbow',
  },
  magic: {
    head:   'Mystic Hat',
    body:   'Mystic Robe Top',
    legs:   'Mystic Robe Bottom',
    hands:  'Barrows Gloves',
    feet:   'Mystic Boots',
    neck:   'Occult Necklace',
    cape:   'God Cape (i)',
    ring:   'Seers Ring',
    shield: null,
    weapon: 'Trident of the Seas',
  },
};

/**
 * Build the best gear setup for a given budget and style.
 * ownedItemNames: Set of item names the player already owns (cost 0).
 * Returns { gear, spent, remaining }
 */
export function buildBudgetSetup(budgetM, style, ownedItemNames = new Set(), livePrices = {}) {
  style = style || 'melee';
  const eligible = Object.entries(ITEM_PRICES)
    .filter(([, d]) => d.styles.includes(style))
    .sort((a, b) => b[1].tier - a[1].tier); // highest tier first

  const gear = { ...SLOT_FALLBACKS[style] };
  let remaining = budgetM;

  // First pass: place owned items for free (highest tier wins per slot)
  for (const slotName of SLOT_PRIORITY) {
    const ownedCandidates = eligible.filter(([itemName, d]) => d.slot === slotName && ownedItemNames.has(itemName));
    if (ownedCandidates.length > 0) {
      gear[slotName] = ownedCandidates[0][0]; // highest tier owned item
    }
  }

  // Second pass: spend remaining budget on unowned slots
  for (const slotName of SLOT_PRIORITY) {
    if (ownedItemNames.has(gear[slotName])) continue; // already filled with owned item
    const candidates = eligible.filter(([, d]) => d.slot === slotName);
    for (const [itemName, data] of candidates) {
      if (ownedItemNames.has(itemName)) {
        gear[slotName] = itemName; // owned — free
        break;
      }
      if (data.unlock) continue; // earned-only item, not owned — skip
      const cost = livePrices[itemName] ?? (data.gp || 0);
      if (cost <= remaining) {
        gear[slotName] = itemName;
        remaining -= cost;
        break;
      }
    }
  }

  const spent = budgetM - remaining;
  return { gear, spent: Math.round(spent * 10) / 10, remaining: Math.round(remaining * 10) / 10 };
}

/** Get the GE price of a named item (returns 0 for unlocks/unknowns) */
export function getItemPrice(name, livePrice = null) {
  if (!name) return 0;
  if (livePrice != null) return livePrice;
  const entry = ITEM_PRICES[name];
  return entry ? (entry.gp || 0) : 0;
}

/** Sum the cost of a gear object */
export function calcSetupCost(gearObj) {
  return Object.values(gearObj || {})
    .filter(Boolean)
    .reduce((sum, name) => sum + getItemPrice(name), 0);
}
