// The lesser forms of an item: what the wiki's lists name, and what it was before its upgrade, each pair with
// the wiki page that says what the upgrade adds. The setups read it where a list names the upgraded form and
// the bank holds the other (src/shared/setup/lesserForms.js). The names are equipment names (equipment.json),
// compared exactly; an item of another colour counts as the one it is of.
//
// of: the form the lists name. form: the lesser one. same: the styles in which the two do the same where the
// item works at all (where: 'task', on a Slayer task), so that the lesser form stands in the very place of the
// other. In a style that is not named the form gives nothing, and is not offered.
// Of two rows with one form the first whose `of` the list names counts.
const WIKI = 'https://oldschool.runescape.wiki/w/';
const ALL = Object.freeze(['melee', 'ranged', 'magic']);
const MELEE = Object.freeze(['melee']);

export const LESSER_FORMS = Object.freeze([
  // The helmet is made from the mask and has "the +16.67% Attack and Strength boost of an uncharged black mask".
  // Imbued, either gives "+15% bonuses to Ranged and Magic" as well, and nothing more in melee (wiki, Slayer
  // equipment).
  { of: 'Black mask (i)', form: 'Black mask', same: MELEE, where: 'task', source: `${WIKI}Black_mask_(i)` },
  { of: 'Slayer helmet (i)', form: 'Slayer helmet', same: MELEE, where: 'task', source: `${WIKI}Slayer_helmet_(i)` },
  { of: 'Slayer helmet (i)', form: 'Black mask (i)', same: ALL, where: 'task', source: `${WIKI}Slayer_helmet` },
  { of: 'Slayer helmet (i)', form: 'Black mask', same: MELEE, where: 'task', source: `${WIKI}Slayer_helmet` },
].map((row) => Object.freeze(row)));
