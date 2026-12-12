// What a wiki inventory packs a piece of equipment for, where its slot and its style do not say it
// (the review of the no-blank-cells work): a tool, a way out, a weapon that alone harms a monster, a
// thrall book, and what the special attack of a weapon does. takeover.js stands an item in for another
// only where both do the same job. Written by hand from the wiki's item pages; an item that is not
// named here is worn or wielded for its bonuses.

const lower = (value) => (typeof value === 'string' ? value.toLowerCase().trim() : '');

// The metals of a tool, the best first.
const METALS = ['crystal', 'infernal', '3rd age', 'dragon', 'rune', 'gilded', 'adamant', 'mithril', 'black', 'steel', 'iron', 'bronze'];
const metalOf = (name) => {
  const at = METALS.findIndex((metal) => name.startsWith(metal));
  return at < 0 ? METALS.length : at;
};
// The place of a name in a list of names, read from its start ("arclight" of "Arclight (l)").
const placeIn = (list) => (name) => {
  const at = list.findIndex((each) => name.startsWith(each));
  return at < 0 ? list.length : at;
};

const DEMONBANE = ['emberlight', 'arclight', 'darklight', 'silverlight'];
const KERIS = ['keris partisan of amascut', 'keris partisan of breaching', 'keris partisan of corruption', 'keris partisan of the sun', 'keris partisan', 'keris'];
const CROSSBOWS = ['zaryte', 'armadyl', 'dragon crossbow', 'rune', 'adamant', 'mithril', 'steel', 'iron', 'blurite', 'bronze'];

// packs: the wiki names the job is read from. does: the items that do it, or null where nothing but a
// version of the item itself does. rank: the best of them first. tool: none of them is a weapon to
// fight with. also: where none is held, any other item of the slot and the style will do. gear: the same
// where a gear table of the page names the item, which is then worn or wielded there like any other.
const JOBS = [
  { id: 'pickaxe', packs: /\bpickaxe\b/, does: /\bpickaxe\b/, rank: metalOf, tool: true },
  { id: 'axe', packs: /^(bronze|iron|steel|black|mithril|adamant|rune|dragon|crystal|infernal|3rd age|gilded)( felling)? axe\b/, does: /^(bronze|iron|steel|black|mithril|adamant|rune|dragon|crystal|infernal|3rd age|gilded)( felling)? axe\b/, rank: metalOf, tool: true },
  { id: 'harpoon', packs: /\bharpoon\b/, does: /\bharpoon\b/, rank: metalOf, tool: true },
  { id: 'machete', packs: /\bmachete\b/, does: /\bmachete\b/, rank: () => 0, tool: true },
  { id: 'fairy rings', packs: /^(dramen|lunar) staff\b/, does: /^(dramen|lunar) staff\b/, rank: () => 0, tool: true },
  // A Mith grapple is shot with any crossbow; the wiki packs a Bronze one for nothing else.
  { id: 'grapple', packs: /^bronze crossbow\b/, does: /^(zaryte|armadyl|dragon|rune|adamant|mithril|steel|iron|blurite|bronze) crossbow\b/, rank: placeIn(CROSSBOWS) },
  { id: 'light thrown weapon', packs: /^(bronze|iron|steel|black|mithril|adamant|rune|dragon) (knife|dart)\b/, does: /^(bronze|iron|steel|black|mithril|adamant|rune|dragon) (knife|dart)\b/, rank: metalOf },
  // Thrown for the blast, which hits everything around the target.
  { id: 'chinchompa', packs: /\bchinchompa\b/, does: /\bchinchompa\b/, rank: placeIn(['black', 'red', 'chinchompa', 'grey']) },
  { id: 'demonbane', packs: /^(emberlight|arclight|darklight|silverlight)\b/, does: /^(emberlight|arclight|darklight|silverlight)\b/, rank: placeIn(DEMONBANE), gear: true },
  { id: 'kalphites', packs: /^keris\b(?! partisan of the sun)/, does: /^keris\b/, rank: placeIn(KERIS), gear: true },
  { id: 'halberd', packs: /\bhalberd\b/, does: /\bhalberd\b/, rank: placeIn(['noxious', 'crystal', 'dragon', 'rune', 'adamant', 'mithril', 'black', 'white', 'steel', 'iron', 'bronze']), also: true },
  // The rest: a special effect, a teleport, a way into a room. tool where it is in the weapon slot.
  { id: 'of its own', packs: /^(pet rock|rune thrownaxe|dinh's bulwark|soulflame horn|wilderness sword|slayer's staff|rod of ivandis|fletching knife|butterfly net|magic butterfly net)\b/, does: null, tool: true },
  { id: 'of its own', packs: /^((blisterwood|ivandis) (flail|sickle)|keris partisan of the sun|mith grapple)\b/, does: null },
  { id: 'of its own', packs: /^(book of the dead|unholy book|holy book|book of balance|book of law|book of war|lightbearer|phoenix necklace|ring of (shadows|dueling|wealth|recoil|returning|life)|slayer ring|games necklace|skills necklace|burning amulet|digsite pendant|drakan's medallion|necklace of passage|pendant of ates|giantsoul amulet|sailors' amulet|xeric's talisman|max cape|construct\. cape|crafting cape|ghommal's hilt|bracelet of slaughter|expeditious bracelet|cowbell amulet|insulated boots)/, does: null },
  { id: 'of its own', packs: /^mythical (max )?cape\b/, does: null, gear: true },
  { id: 'of its own', packs: /^(explorer's ring|ardougne cloak|karamja gloves|falador shield|desert amulet|morytania legs|varrock armour|kandarin headgear|fremennik sea boots|rada's blessing|western banner)\b/, does: null },
];

// name: a wiki name. → { id, does(name), rank(name), tool, also, gear } for an item that is packed for a job
// of its own; null for one that is worn or wielded for its bonuses.
export function jobOfItem(name) {
  const job = JOBS.find(({ packs }) => packs.test(lower(name)));
  if (job === undefined) return null;
  return {
    id: job.id,
    does: (other) => job.does !== null && job.does.test(lower(other)),
    rank: (other) => (job.does === null ? 0 : job.rank(lower(other))),
    tool: job.tool === true,
    also: job.also === true,
    gear: job.gear === true,
  };
}

// What the special attack of a weapon is packed for.
//   drain   lowers the monster's defence, so that what follows hits more often
//   damage  hits for more than the weapon of the setup does
//   heal, prayer  gives back hitpoints or prayer points
//   freeze  holds the target
//   skill   raises a skill; never packed for a fight
const SPECIALS = [
  ['drain', /^(bandos godsword|dragon warhammer|elder maul|barrelchest anchor|bone dagger|statius's warhammer|tonalztics of ralos|seercull|emberlight|arclight|darklight)\b/],
  ['heal', /^saradomin godsword\b/],
  ['prayer', /^(ancient mace|eldritch nightmare staff)\b/],
  ['freeze', /^(zamorak godsword|ice ancient sceptre)\b/],
  ['skill', /^(dragon|infernal|crystal|3rd age) (pickaxe|axe|felling axe|harpoon)\b|^(dragon battleaxe|excalibur|staff of (the dead|light|balance)|toxic staff of the dead)\b/],
  ['damage', /^(dragon claws|burning claws|voidwaker|dragon dagger|abyssal dagger|crystal halberd|dragon halberd|noxious halberd|armadyl godsword|ancient godsword|granite maul|dragon mace|dragon sword|dragon longsword|saradomin sword|saradomin's blessed sword|abyssal bludgeon|crimson kisten|arkan blade|zaryte crossbow|armadyl crossbow|dark bow|magic shortbow|magic longbow|heavy ballista|light ballista|toxic blowpipe|webweaver bow|dragon knife|dragon thrownaxe|morrigan's|vesta's|volatile nightmare staff|accursed sceptre|osmumten's fang|soulreaper axe|ursine chainmace|fang of the hound)\b/],
];
// name: a wiki name of a weapon. → 'drain' | 'damage' | 'heal' | 'prayer' | 'freeze' | 'skill' | null
export const specialJobOf = (name) => SPECIALS.find(([, names]) => names.test(lower(name)))?.[0] ?? null;

// Weapons nobody fights with for their own sake: where one is packed and no table of the page names it,
// it is there for its special attack.
const ONLY_SPECIAL = /^(bandos godsword|dragon warhammer|elder maul|barrelchest anchor|bone dagger|saradomin godsword|ancient mace|eldritch nightmare staff|zamorak godsword|dragon claws|burning claws|voidwaker|dragon dagger|crystal halberd|armadyl godsword|granite maul|dragon mace|crimson kisten|volatile nightmare staff)\b/;
export const isPackedForSpecial = (name) => ONLY_SPECIAL.test(lower(name));

// The gem of an enchanted bolt, which is what the bolt is packed for (Sapphire bolts (e) drain prayer,
// Ruby bolts (e) hit a high health bar hardest). null for any other ammunition.
const GEM = /^(opal|jade|pearl|topaz|sapphire|emerald|ruby|diamond|dragonstone|onyx)\b.*\(e\)$/;
export const gemOf = (name) => GEM.exec(lower(name))?.[1] ?? null;

// A staff that only fires its own attack; any other casts the spells of the player.
export const isPoweredStaff = (row) => row?.category === 'Powered Staff';

// Monsters a melee weapon reaches only with the length of a halberd, by activity
// (https://oldschool.runescape.wiki/w/Zulrah).
const HALBERD_ONLY = ['boss:zulrah'];
export const needsHalberd = (activityId) => HALBERD_ONLY.includes(activityId);
