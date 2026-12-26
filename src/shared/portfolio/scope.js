// What GearScape cannot judge the use of: gear that goes as it is used, and gear that is used where it does
// not look. row: a row of the equipment data.

// Thrown weapons and chinchompas by their category, as in upgrades.js. Two of the Thrown are no such thing: a
// blowpipe fires darts, and the Tonalztics of ralos come back to the hand.
const SPENT = ['Thrown', 'Chinchompas'];
const COMES_BACK = /\b(blowpipe|tonalztics)\b/i;
// Worn in the ammunition slot, and fired by nothing.
const NO_AMMUNITION = /\b(blessing|penny)\b/i;

// Whether it is ammunition, a thrown weapon or a chinchompa. Darts in a blowpipe and arrows in a quiver are in
// no container GearScape reads, so that none was seen says nothing.
export const isSpent = ({ slot, category, name }) => (slot === 'ammo' ? !NO_AMMUNITION.test(name) : SPENT.includes(category) && !COMES_BACK.test(name));

// Gear whose own effect works in the Wilderness alone: the weapons that take revenant ether, and what helps
// against revenants. In lower case, without the "(a)", "(u)" or "(au)" of a version.
const WILDERNESS = new Set([
  "craw's bow", 'webweaver bow', "viggora's chainmace", 'ursine chainmace', "thammaron's sceptre", 'accursed sceptre',
  'bracelet of ethereum', 'amulet of avarice',
]);
const VERSION = / \(\w+\)$/;
const COLLECTED = /^(3rd age|gilded)\b/i;
const statsOf = ({ bonuses, offensive, defensive }) => [bonuses, offensive, defensive].flatMap((stats) => Object.values(stats));

// skilling: a Set of names in lower case. → where the item is used that GearScape does not look, or null for gear
// that is fought in.
export function blindTo(row, { skilling }) {
  const name = row.name.toLowerCase();
  if (WILDERNESS.has(name.replace(VERSION, ''))) return 'wilderness';
  if (skilling.has(name)) return 'skilling';
  if (COLLECTED.test(name)) return 'collectible';
  return statsOf(row).every((stat) => stat === 0) ? 'plain' : null;
}

// rows: every version of one item. A broken or an empty one has no stats, so gear is 'plain' only when all of them
// are; any other reason holds for all when it holds for one.
export function blindFamily(rows, { skilling }) {
  const found = new Set(rows.map((row) => blindTo(row, { skilling })));
  const named = ['wilderness', 'skilling', 'collectible'].find((blind) => found.has(blind));
  return named ?? (found.has('plain') && !found.has(null) ? 'plain' : null);
}
