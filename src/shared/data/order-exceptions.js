// What the order of the wiki's gear lists cannot say of an item, and the rule that reads the order
// (src/shared/setup/better.js) must know: facts of the game, each with the wiki page it was read from.
// The names are equipment names (equipment.json), compared exactly.

// They help the spells of one element, so they are worth nothing with a powered staff or any other spell.
// Wiki, One-defence pure, of the Elemental amulet: "Better than Amulet of fury when using elemental
// spells, this also applies to its 4 elemental variants"; Slayer task/Drakes, of the Tome of Water: "Use
// with water spells".
export const ONE_ELEMENT_ITEMS = Object.freeze([
  'Tome of Fire', 'Tome of Water', 'Tome of Earth',
  'Elemental amulet', 'Amulet of fire', 'Amulet of air', 'Amulet of water', 'Amulet of earth',
]);

// The Slayer categories whose monsters live in the Wilderness alone, though more masters than Krystilia
// assign them (revenants count as ghosts). Wiki, Slayer task/Ghosts, of the Revenants: "Only found in the
// Wilderness". The categories that Krystilia alone assigns are read from the monsters.
export const WILDERNESS_CATEGORIES = Object.freeze(['Revenants']);

// What is worn at one boss for more than its bonuses, by the key of boss-keys.json. Wiki, Sarachnis/Strategies,
// of the Aranea boots: they "allow the player to avoid Sarachnis' web attack"; Abyssal Sire/Strategies, of the
// Bloodbark armour: "with Ancient blood sceptre for additional healing".
export const WORN_AT = Object.freeze({
  sarachnis: ['Aranea boots'],
  'abyssal-sire': ['Bloodbark body', 'Bloodbark legs'],
});

// The God Wars Dungeon, where the followers of a god leave a player alone who wears an item of that god
// (wiki, God Wars Dungeon, God equipment). 'Ancient' stands for Zaros, as it does in the names of his items.
// The gods whose followers are at each boss, by its key of boss-keys.json: the table "Protection required"
// of that section.
export const GODS_AT = Object.freeze({
  kreearra: ['Armadyl', 'Zamorak'],
  'general-graardor': ['Bandos', 'Zamorak'],
  'commander-zilyana': ['Saradomin', 'Zamorak'],
  'kril-tsutsaroth': ['Zamorak'],
  nex: ['Ancient'],
});
// Items that carry the name of a god and are not his: the mace is of Bandos, and the shield is of the wyverns.
export const NOT_OF_THE_GOD = Object.freeze(['Ancient mace', 'Ancient wyvern shield']);
// The items of each god that do not carry its name, from the table of items of the same section. One
// that does (Armadyl helmet, Rune kiteshield (Bandos)) is its god's by the name.
export const GOD_ITEMS = Object.freeze({
  Armadyl: ["Craw's bow", 'Webweaver bow', 'Book of Law', 'Honourable blessing'],
  Bandos: ['Ancient mace', 'Book of War', 'Guardian boots', 'Echo boots', 'War blessing'],
  Saradomin: [
    'Staff of Light', 'Hallowed hammer', 'Holy Scythe of Vitur', 'Holy ghrazi rapier', 'Holy sanguinesti staff', 'Sunspear',
    'Holy book', 'Hallowed focus', 'Rondache', 'Justiciar faceguard', 'Justiciar chestguard', 'Justiciar legguards', "Monk's robe top", "Monk's robe",
    'Holy wraps', 'Holy sandals', 'Holy moleys', 'Devout boots', 'Holy symbol', 'Hallowed symbol', 'Hallowed ring', 'Ring of endurance',
    'Holy blessing', 'Hallowed grapple',
  ],
  Zamorak: [
    'Staff of the Dead', 'Toxic Staff of the Dead', 'Staff of Light', 'Staff of Balance', 'Dragon hunter lance', "Thammaron's sceptre", "Thammaron's sceptre (a)",
    'Accursed sceptre', 'Accursed sceptre (a)', "Viggora's chainmace", 'Ursine chainmace', "Inquisitor's mace", 'Unholy blessing',
    'Unholy book', 'Unholy symbol', 'Elder chaos hood', 'Elder chaos top', 'Elder chaos robe', "Inquisitor's great helm", "Inquisitor's hauberk",
    "Inquisitor's plateskirt", 'Oathplate helm', 'Oathplate chest', 'Oathplate legs', "Dagon'hai hat", "Dagon'hai robe top", "Dagon'hai robe bottom",
    'Elite black full helm', 'Elite black platebody', 'Elite black platelegs', 'Dark squall hood', 'Dark squall robe top', 'Dark squall robe bottom',
  ],
  Ancient: [
    'Venator bow', 'Zaryte crossbow', 'Imbued ancient max hood', 'Imbued ancient max cape',
    'Book of Darkness', 'Torva full helm', 'Torva platebody', 'Torva platelegs', 'Virtus mask', 'Virtus robe top', 'Virtus robe bottom',
    'Hood of darkness', 'Robe top of darkness', 'Robe bottom of darkness', 'Gloves of darkness', 'Boots of darkness', 'Zaryte vambraces',
  ],
});
