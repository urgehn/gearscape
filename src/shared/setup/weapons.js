// Weapon facts (amendment 8.5 and 8.6), read from a row of equipment.json: the combat class of
// a weapon, whether it takes both hands, which ammunition it fires, and the class of any piece
// of gear by its offensive bonuses. A row that is missing answers like a weapon nothing is
// known about: melee, one hand, no ammunition.

const RANGED_CATEGORIES = new Set(['Bow', 'Crossbow', 'Thrown', 'Chinchompas', 'Salamander']);
const STAFF_CATEGORIES = new Set(['Staff', 'Powered Staff', 'Bladed Staff']);
// A staff is a magic weapon while its magic attack is at least this share of its best melee attack.
const MAGIC_SHARE = 0.25;
// How many times magic damage counts next to an attack bonus. One percent of damage is worth
// far more than one point of attack, and no piece has magic damage without being magic gear.
const MAGIC_DAMAGE_WEIGHT = 10;

// Bows that make their own arrows and leave the ammo slot free, by the start of their name.
// equipment.json files them under Bow like any other. The wiki's gear tables say so in their
// notes: a blessing "if using Craw's bow/Webweaver bow/Bow of Faerdhinen" (Venenatis/Strategies)
// and "only if bringing a bow of Faerdhinen, toxic blowpipe, or crystal bow" (Tombs of
// Amascut/Strategies).
const OWN_AMMO_BOWS = ['bow of faerdhinen', 'crystal bow', "craw's bow", 'webweaver bow'];

const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const lowerName = (row) => (typeof row?.name === 'string' ? row.name.toLowerCase() : '');
const bestMelee = (row) => Math.max(num(row?.offensive?.stab), num(row?.offensive?.slash), num(row?.offensive?.crush));

function classOf(row) {
  if (RANGED_CATEGORIES.has(row?.category)) return 'ranged';
  const magic = num(row?.offensive?.magic);
  if (STAFF_CATEGORIES.has(row?.category) && magic > 0 && magic >= MAGIC_SHARE * bestMelee(row)) return 'magic';
  return 'melee';
}

// What the weapon fires from the ammo slot. The name is asked before the category: the
// calculator files the ballistas under Crossbow and the atlatl under Bow.
function takes(row) {
  const name = lowerName(row);
  if (name.includes('ballista')) return 'javelin';
  if (name.includes('atlatl')) return 'atlatlDart';
  if (OWN_AMMO_BOWS.some((bow) => name.startsWith(bow))) return null;
  if (row?.category === 'Bow') return 'arrow';
  if (row?.category === 'Crossbow') return name.startsWith("karil's crossbow") ? 'boltRack' : 'bolt';
  return null;
}

// row: the equipment.json row of a weapon.
// → { cls: 'melee'|'ranged'|'magic', twoHanded: boolean, takes: AmmoKind|null }
// AmmoKind: 'arrow' | 'bolt' | 'boltRack' | 'javelin' | 'atlatlDart'. null for a weapon that
// fires nothing from the ammo slot: a thrown weapon, a blowpipe, a staff, a melee weapon.
export function weaponFacts(row) {
  return { cls: classOf(row), twoHanded: row?.isTwoHanded === true, takes: takes(row) };
}

// row: the equipment.json row of an ammo-slot item. → AmmoKind | 'blessing' | 'other'
export function ammoKindOf(row) {
  const name = lowerName(row);
  if (name.includes('blessing')) return 'blessing';
  if (name === 'bolt rack') return 'boltRack';
  if (name.includes('bolt')) return 'bolt';
  if (name.includes('arrow')) return 'arrow';
  if (name.includes('javelin')) return 'javelin';
  if (name === 'atlatl dart') return 'atlatlDart';
  return 'other';
}

// Whether the weapon fires this ammunition. Which tier of arrow or bolt a bow or crossbow can
// fire is in no dataset and is not looked at.
export function ammoFits(ammoRow, weaponRow) {
  return weaponFacts(weaponRow).takes === ammoKindOf(ammoRow);
}

// The class a piece of gear is worn for: the largest of its melee bonus (best of stab, slash
// and crush, plus strength), its ranged bonus (attack plus strength) and its magic bonus
// (attack plus magic damage). → 'melee'|'ranged'|'magic', or null for a piece without a
// positive one. On a tie the first of melee, ranged, magic.
export function gearClass(row) {
  const scores = [
    ['melee', bestMelee(row) + num(row?.bonuses?.str)],
    ['ranged', num(row?.offensive?.ranged) + num(row?.bonuses?.ranged_str)],
    ['magic', num(row?.offensive?.magic) + MAGIC_DAMAGE_WEIGHT * num(row?.bonuses?.magic_str)],
  ];
  const [cls, score] = scores.reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  return score > 0 ? cls : null;
}
