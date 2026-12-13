// Weapon facts (amendment 8.5 and 8.6), read from a row of equipment.json: the combat class of
// a weapon, whether it takes both hands, which ammunition it fires, and the class of any piece
// of gear by its offensive bonuses. A row that is missing answers like a weapon nothing is
// known about: melee, one hand, no ammunition.
//
// And the label hint (8.4): what the label of a setup says about the weapon it is written for,
// and about its combat class.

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

// Whether a weapon is of no one style: an atlatl shoots by the strength bonus of melee gear, and a salamander
// fights in any of the three.
export const isOfNoOneStyle = (row) => row?.category === 'Salamander' || takes(row) === 'atlatlDart';

// The style a setup fights in, by the weapon in hand. cls: the class of its table, or null.
// → 'melee'|'ranged'|'magic': that of the weapon, whatever row 1 of the table names. A staff that deals magic
// damage casts in a table for magic, however hard it hits (Ahrim's staff, the Staff of the Dead). null without
// a weapon, and with one of no one style: the table then says what the setup is worn for.
export function styleInHand(row, cls = null) {
  if (row === null || typeof row !== 'object' || isOfNoOneStyle(row)) return null;
  return cls === 'magic' && STAFF_CATEGORIES.has(row.category) && num(row.bonuses?.magic_str) > 0 ? 'magic' : classOf(row);
}

// The fewest ticks an attack takes. equipment.json gives every weapon a speed of 3 to 9; the
// weapon-slot items that are none (greegrees, crates, flags, toys) have 0 or -1.
const MIN_ATTACK_TICKS = 2;

// row: the equipment.json row of a weapon-slot item.
// → whether it is a weapon to fight with: it has an attack speed, and an attack or a strength
// bonus above zero of its own class (stab, slash or crush and strength for melee; ranged attack
// and ranged strength; magic attack and magic damage). The weapon slot also holds 617 rows that
// are none: greegrees, tools without a bonus, crates, banners, flowers, and the inactive and
// worn-out versions of real weapons, whose bonuses are gone. On the equipment data the two
// tests agree: every row without a speed is also without a bonus. A fill is never one of them.
export function isUsableWeapon(row) {
  if (row === null || typeof row !== 'object') return false;
  if (!(typeof row.speed === 'number' && row.speed >= MIN_ATTACK_TICKS)) return false;
  const cls = classOf(row);
  if (cls === 'ranged') return num(row.offensive?.ranged) > 0 || num(row.bonuses?.ranged_str) > 0;
  if (cls === 'magic') return num(row.offensive?.magic) > 0 || num(row.bonuses?.magic_str) > 0;
  return bestMelee(row) > 0 || num(row.bonuses?.str) > 0;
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

// Whether it is a grapple, which a crossbow shoots across a gap and no fight is fought with.
export const isGrapple = (row) => /\bgrapple$/.test(lowerName(row));

// The strongest arrow a wooden bow fires and the strongest bolt a crossbow fires, which no dataset
// says, from the wiki's pages of the bows, the crossbows and their ammunition
// (https://oldschool.runescape.wiki/w/Arrows, .../w/Bolts, .../w/Dragon_bolts, .../w/Rune_crossbow). Each row: the start of a name, its tier. A
// name of no row sets no limit, and what it fires is not known (ammoTierKnown()).
const BOW_TIERS = [[/^(training bow|shortbow|longbow)\b/, 1], [/^oak\b/, 2], [/^willow\b/, 3], [/^maple\b/, 4], [/^yew\b/, 5], [/^magic\b/, 6], [/^(twisted bow|dark bow|3rd age bow|venator bow|scorching bow)\b/, 7]];
const ARROW_TIERS = [[/^(bronze|iron)\b/, 1], [/^steel\b/, 2], [/^mithril\b/, 3], [/^adamant\b/, 4], [/^(rune|ice)\b/, 5], [/^(amethyst|broad)\b/, 6], [/^dragon\b/, 7]];
const CROSSBOW_TIERS = [[/^bronze\b/, 1], [/^blurite\b/, 2], [/^iron\b/, 3], [/^steel\b/, 4], [/^mithril\b/, 5], [/^adamant\b/, 6], [/^rune\b/, 7], [/^(dragon|armadyl|zaryte)\b/, 8]];
const BOLT_TIERS = [[/\bdragon bolts\b/, 8], [/^(runite|broad|amethyst|dragonstone|onyx)\b/, 7], [/^(adamant|ruby|diamond)\b/, 6], [/^(mithril|sapphire|emerald)\b/, 5], [/^(steel|topaz)\b/, 4], [/^(iron|pearl)\b/, 3], [/^(blurite|jade)\b/, 2], [/^(bronze|opal)\b/, 1]];
const tierOf = (tiers, row) => tiers.find(([name]) => name.test(lowerName(row)))?.[1] ?? null;

// → { most, tier } of a weapon and ammunition of the kind it fires; null for a kind without tiers.
function tiersOf(kind, ammoRow, weaponRow) {
  if (kind !== 'arrow' && kind !== 'bolt') return null;
  return { most: tierOf(kind === 'arrow' ? BOW_TIERS : CROSSBOW_TIERS, weaponRow), tier: tierOf(kind === 'arrow' ? ARROW_TIERS : BOLT_TIERS, ammoRow) };
}
// Whether the weapon fires this ammunition: of its kind, and of no tier known to be above it.
export function ammoFits(ammoRow, weaponRow) {
  const { takes: kind } = weaponFacts(weaponRow);
  if (kind !== ammoKindOf(ammoRow)) return false;
  const tiers = tiersOf(kind, ammoRow, weaponRow);
  return tiers === null || tiers.most === null || tiers.tier === null || tiers.tier <= tiers.most;
}
// Whether it is known that the weapon fires ammunition of this tier.
export function ammoTierKnown(ammoRow, weaponRow) {
  const tiers = tiersOf(weaponFacts(weaponRow).takes, ammoRow, weaponRow);
  return tiers === null || (tiers.most !== null && tiers.tier !== null);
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

// The least attack bonus of a style an all-round piece has to do a job of that style with: Barrows
// gloves and an Amulet of power have it, a Fire cape (+1 of everything) does not.
const ALL_ROUND_ATTACK = 5;
// Whether a piece of another class gives a style something: a strength bonus of it, or an attack bonus
// of some size.
export function gives(row, cls) {
  const attack = cls === 'ranged' ? [row?.offensive?.ranged] : cls === 'magic' ? [row?.offensive?.magic] : [row?.offensive?.stab, row?.offensive?.slash, row?.offensive?.crush];
  const strength = cls === 'ranged' ? row?.bonuses?.ranged_str : cls === 'magic' ? row?.bonuses?.magic_str : row?.bonuses?.str;
  return strength > 0 || attack.some((value) => value >= ALL_ROUND_ATTACK);
}

// Phrases taken out of a label before its words are read. Akkha's Shadow is a monster of the
// Tombs of Amascut; the table with that style lists Tumeken's shadow, and the `shadow` rule
// would take the setup for one that was written for that staff.
export const LABEL_HINT_IGNORE = Object.freeze(["akkha's shadow"]);

// The table of 8.4: a word of the label, and the weapons a label with that word asks for.
const inCategory = (category) => (row) => row.category === category;
const nameHas = (part) => (row) => lowerName(row).includes(part);
const isNamed = (name) => (row) => lowerName(row) === name;
// `text` is the weapon in words, as a sentence says what the setup was written for.
const HINT_RULES = [
  { words: ['crossbow'], text: 'a crossbow', accepts: inCategory('Crossbow') },
  { words: ['blowpipe'], text: 'a blowpipe', accepts: nameHas('blowpipe') },
  // "Ranged (crossbow)" is no bow setup: the word crossbow switches this rule off.
  { words: ['bow', 'tbow', 'bowfa'], text: 'a bow', unless: 'crossbow', accepts: inCategory('Bow') },
  { words: ['atlatl'], text: 'an atlatl', accepts: nameHas('atlatl') },
  { words: ['chin', 'chinchompa'], text: 'chinchompas', accepts: inCategory('Chinchompas') },
  { words: ['scythe'], text: 'a scythe', accepts: inCategory('Scythe') },
  { words: ['shadow'], text: "Tumeken's shadow", accepts: isNamed("tumeken's shadow") },
  { words: ['bulwark'], text: "Dinh's bulwark", accepts: nameHas('bulwark') },
  { words: ['dharok'], text: "Dharok's greataxe", accepts: isNamed("dharok's greataxe") },
];
// The first word of a listed weapon's name is a hint of its own from this many letters on
// ("Scythe", "Hallowfell", "Dharok's"); "Toxic" and "Magic" are too short to be one.
const NAME_WORD_LETTERS = 6;

const WORD = /[a-z']+/g;
const letters = (word) => word.replaceAll("'", '').length;

// The words of a label, in lower case, without the phrases that mean something else. The wiki
// writes an apostrophe either way.
function labelWords(label) {
  if (typeof label !== 'string') return [];
  let text = label.toLowerCase().replaceAll('\u2019', "'");
  for (const phrase of LABEL_HINT_IGNORE) text = text.replaceAll(phrase, ' ');
  return text.match(WORD) ?? [];
}

// The words of a label that name a combat class.
const CLASS_WORDS = new Map([
  ['melee', 'melee'],
  ['ranged', 'ranged'],
  ['range', 'ranged'],
  ['magic', 'magic'],
  ['mage', 'magic'],
]);

// Amendment 8.3 step 5: what the label of a setup says about its combat class.
// variant: { tabLabel, style }. → 'melee'|'ranged'|'magic': the one class that a whole word of
// the tab label or of the style names; null when they name none, or more than one ("Max Magic
// & Ranged"). Selection asks it only for a table whose weapon rows do not settle the class.
export function labelClass(variant) {
  const words = [...labelWords(variant?.tabLabel), ...labelWords(variant?.style)];
  const classes = new Set(words.filter((word) => CLASS_WORDS.has(word)).map((word) => CLASS_WORDS.get(word)));
  return classes.size === 1 ? [...classes][0] : null;
}

// The equipment rows of the weapons that the `weapon` and `twoHanded` lists of a variant name:
// for every alternative that is an item or a group of that slot, the row of each of its ids,
// each row once, in the order of the lists. This is what labelHint() is given.
// variant: a Variant of an Activity (its alternatives carry `ref`). index: the wiki item index.
export function listedWeaponRows(variant, index) {
  const rows = new Map();
  for (const slot of ['weapon', 'twoHanded']) {
    const cells = variant?.gear?.slots?.[slot];
    for (const cell of Array.isArray(cells) ? cells : []) {
      for (const { ref } of cell.parts.flatMap((part) => part.tiers.flatMap((tier) => tier.alts))) {
        if (!ref || ref.kind === 'text' || !ref.slotOk) continue;
        for (const id of ref.itemIds) {
          const row = index.equipmentFor(id);
          if (row?.slot === 'weapon' && !rows.has(row.id)) rows.set(row.id, row);
        }
      }
    }
  }
  return [...rows.values()];
}

// Amendment 8.4. variant: { tabLabel, style }. weaponRows: the equipment rows of the weapons
// its weapon lists name, from listedWeaponRows().
// → { label, weapon, test(row) → boolean }, or null. `test` says whether a weapon is one the
// label asks for: a rule of the table whose word is in the tab label or the style accepts it,
// or its name is that of a listed weapon whose first word is in them. `label` is the style
// when one of those words came from it, else the tab label. `weapon` is what the label asks
// for, in words ("a crossbow", "an atlatl", "Osmumten's fang", "a crossbow or a blowpipe"): it
// is what SKIP_LABEL and LABEL_MISMATCH say the setup was written for, where the label itself
// ("Ranged (Atlatl)") would be followed by "None was found". null when no word of the labels says
// anything about a weapon, and when none of the listed weapons is one the label asks for: the
// hint then has nothing to choose among.
export function labelHint(variant, weaponRows) {
  const rows = (Array.isArray(weaponRows) ? weaponRows : []).filter((row) => row !== null && typeof row === 'object');
  const tabWords = new Set(labelWords(variant?.tabLabel));
  const styleWords = new Set(labelWords(variant?.style));
  const inLabels = (word) => tabWords.has(word) || styleWords.has(word);

  const accepting = [];
  const texts = [];
  let fromStyle = false;
  const add = (words, accepts, text) => {
    accepting.push(accepts);
    if (text !== null && !texts.some((said) => said.toLowerCase() === text.toLowerCase())) texts.push(text);
    fromStyle ||= words.some((word) => styleWords.has(word));
  };

  for (const rule of HINT_RULES) {
    const words = rule.words.filter(inLabels);
    if (words.length > 0 && !(rule.unless && inLabels(rule.unless))) add(words, rule.accepts, rule.text);
  }
  const byRule = [...accepting];
  for (const name of new Set(rows.map(lowerName))) {
    const [word = ''] = name.match(WORD) ?? [];
    if (letters(word) < NAME_WORD_LETTERS || !inLabels(word)) continue;
    // A weapon that a rule's word already takes ("a scythe") is not named a second time.
    const listed = rows.find((row) => lowerName(row) === name);
    add([word], isNamed(name), byRule.some((accepts) => accepts(listed)) ? null : listed.name);
  }
  if (accepting.length === 0) return null;

  const test = (row) => row !== null && typeof row === 'object' && accepting.some((accepts) => accepts(row));
  if (!rows.some(test)) return null;
  const weapon = texts.length < 2 ? texts[0] : `${texts.slice(0, -1).join(', ')} or ${texts.at(-1)}`;
  return { label: fromStyle ? variant.style : variant.tabLabel, weapon, test };
}
