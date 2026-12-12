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
