// The lesser forms of an item: what the wiki's lists name, and what it was before its upgrade, each pair with
// the wiki page that says what the upgrade adds. The setups read it where a list names the upgraded form and
// the bank holds the other (src/shared/setup/lesserForms.js). The names are equipment names (equipment.json),
// compared exactly; an item of another colour counts as the one it is of.
//
// of: the form the lists name. form: the lesser one. Each row is one of two kinds:
//   same    the styles in which the two do the same, so that the lesser form stands in the very place of the
//           other. In a style that is not named the form gives nothing, and is not offered;
//   less    the styles in which the lesser form does less of what the other does. It stands directly below the
//           other, and above the next row of the list, unless the wiki's order says otherwise.
// where: an item that is worn for an effect, and what that works against: 'task', on a Slayer task; 'undead'.
// Of two rows with one form the first whose `of` the list names counts.
const WIKI = 'https://oldschool.runescape.wiki/w/';
const ALL = Object.freeze(['melee', 'ranged', 'magic']);
const MELEE = Object.freeze(['melee']);
const page = (name) => `${WIKI}${name.replaceAll(' ', '_')}`;
const upgraded = (form, of) => ({ of, form, less: ALL, source: page(of) });

export const LESSER_FORMS = Object.freeze([
  // The helmet is made from the mask and has "the +16.67% Attack and Strength boost of an uncharged black mask".
  // Imbued, either gives "+15% bonuses to Ranged and Magic" as well, and nothing more in melee (wiki, Slayer
  // equipment).
  { of: 'Black mask (i)', form: 'Black mask', same: MELEE, where: 'task', source: page('Black mask (i)') },
  { of: 'Slayer helmet (i)', form: 'Slayer helmet', same: MELEE, where: 'task', source: page('Slayer helmet (i)') },
  { of: 'Slayer helmet (i)', form: 'Black mask (i)', same: ALL, where: 'task', source: page('Slayer helmet') },
  { of: 'Slayer helmet (i)', form: 'Black mask', same: MELEE, where: 'task', source: page('Slayer helmet') },
  // Enchanted it gives 20% for 16.67%; imbued it gives that to Ranged and Magic as well.
  { of: 'Salve amulet(ei)', form: 'Salve amulet (e)', same: MELEE, where: 'undead', source: page('Salve amulet(ei)') },
  { of: 'Salve amulet(ei)', form: 'Salve amulet(i)', less: ALL, where: 'undead', source: page('Salve amulet(ei)') },
  { of: 'Salve amulet(ei)', form: 'Salve amulet', less: MELEE, where: 'undead', source: page('Salve amulet(ei)') },
  { of: 'Salve amulet (e)', form: 'Salve amulet', less: MELEE, where: 'undead', source: page('Salve amulet (e)') },
  // Fortified with armadylean plates: the same accuracy and ranged strength, more defence, and prayer.
  upgraded('Masori mask', 'Masori mask (f)'),
  upgraded('Masori body', 'Masori body (f)'),
  upgraded('Masori chaps', 'Masori chaps (f)'),
  upgraded("Elidinis' ward", "Elidinis' ward (f)"),
  // Imbued, a ring has twice its bonuses, and a god cape magic damage.
  upgraded('Archers ring', 'Archers ring (i)'),
  upgraded('Berserker ring', 'Berserker ring (i)'),
  upgraded('Seers ring', 'Seers ring (i)'),
  upgraded('Warrior ring', 'Warrior ring (i)'),
  upgraded('Tyrannical ring', 'Tyrannical ring (i)'),
  upgraded('Treasonous ring', 'Treasonous ring (i)'),
  upgraded('Granite ring', 'Granite ring (i)'),
  upgraded('Ring of suffering', 'Ring of suffering (i)'),
  upgraded('Ring of the gods', 'Ring of the gods (i)'),
  upgraded('Saradomin cape', 'Imbued Saradomin cape'),
  upgraded('Guthix cape', 'Imbued Guthix cape'),
  upgraded('Zamorak cape', 'Imbued Zamorak cape'),
].map((row) => Object.freeze(row)));
