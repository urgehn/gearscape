// The reason catalogue of the Setup Advisor (amendment section 9): every sentence the advisor
// shows, the parameters it takes, where its fact comes from and how serious it is.
// A Reason is plain data built by reason(); reasonSentence() turns it into text. No other module
// composes a sentence, and no sentence says what the user owns: only what was found in the
// synced bank.

import { FILE_DATED_SOURCES } from '../account.js';
import { formatDay, formatDuration, formatGp, formatNumber, formatSeconds } from '../format.js';
import { sourceLabel } from '../sources.js';

export const PROVENANCE_LABELS = Object.freeze({
  WIKI: 'Wiki',
  RULE: 'Rule',
  ESTIMATE: 'Estimate',
  ACCOUNT: 'Your account',
});

// Whether a parameter carries something to show. The number 0 and the boolean false do.
const has = (value) =>
  value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0);

// A sentence chosen by the value of one parameter. `sentences` maps each allowed value to its
// sentence; a list of pairs is used where the values are not text. A sentence may itself be a
// function of the parameters, where its words follow a count.
function by(selector, sentences) {
  const pairs = Array.isArray(sentences) ? sentences : Object.entries(sentences);
  const choose = (params) => {
    const sentence = pairs.find(([value]) => value === params[selector])?.[1] ?? null;
    return typeof sentence === 'function' ? sentence(params) : sentence;
  };
  return Object.assign(choose, { selector });
}

// A sentence that grows by a second one when an optional parameter has a value.
const plus = (sentence, param, extra) => (params) => (has(params[param]) ? sentence + extra : sentence);

// A sentence with a second form for Recommended mode, which picks nothing and so has nothing to
// say of what is included or left out. The optional parameter `mode` chooses it: without a
// value the sentence of bank mode, with 'recommended' the other, and no sentence for any
// other value. Either form may be a function of the parameters.
function byMode(bank, recommended) {
  const choose = (params) => {
    const sentence = !has(params.mode) ? bank : params.mode === 'recommended' ? recommended : null;
    return typeof sentence === 'function' ? sentence(params) : sentence;
  };
  return Object.assign(choose, { selector: 'mode' });
}

// The article before the name of a task, as "You are on a … task" needs it: "an" before a
// vowel sound ("an Abyssal Demons task", "an Elves task"), "a" before any other, also before a u
// or an e said like "you" and an o said like "won" ("a Unicorns task"). A name that begins with
// "The" brings its own ("You are on The Leviathan task").
const YOU_OR_WON = /^(?:uni|use|usu|uti|ure|eu|ewe|one\b|once)/i;
function articleOf(name) {
  const text = String(name).trim();
  if (/^the\s/i.test(text)) return '';
  return /^[aeiou]/i.test(text) && !YOU_OR_WON.test(text) ? 'an ' : 'a ';
}
// The task a setup is for, with its article: "a Dust Devils task", "a Slayer task" without a name.
const namedTask = (params) => (has(params.task) ? `${articleOf(params.task)}{task} task` : 'a Slayer task');

// A word that follows a count, in the form the count asks for: "1 slot", "11 slots".
const counted = (count, one, many) => (count === 1 ? one : many);

// A sentence that is refused for some parameters. `refused` names the parameter that is at
// fault, or null when the parameters have a sentence, which `sentence` then gives.
function refusing(refused, sentence) {
  const choose = (params) => (refused(params) === null ? sentence(params) : null);
  return Object.assign(choose, { selector: refused });
}

const NOT_ON_LIST = "Not on the wiki's list for this setup.";
const NO_WEAPON_LIST = 'The wiki lists no weapon for this setup.';
// How the sentence of a weapon fill begins: a table without any weapon list has no list the
// weapon could be missing from.
const unlisted = (params) => (params.noList === true ? NO_WEAPON_LIST : NOT_ON_LIST);
const NONE_FOUND = 'None was found in your synced bank.';
const ON_SPECIAL_LIST = "On the wiki's special-attack list for this setup.";
// A combat class as a sentence says what cannot harm a monster.
const HARM_WORDS = { melee: 'melee', ranged: 'ranged attacks', magic: 'magic' };

// What a row of the required-items table asks for (amendment 11.5), as the two reasons about
// it word it. `strength` chooses "needed", "strongly recommended" or "recommended", as the
// reason of a slot the row locks does (REQUIRED). `anyOf` holds the names of the row's entries:
// one of them meets the row, so several are "one of" them; with `all` (a set) every one is
// asked for. The row with two ways (a shield or a potion against dragonfire) names its shields
// in `anyOf`, the potion that meets it alone in `immunity`, and the potion that protects in full
// only together with a shield in `withShield` (amendment 10.4).
const STRENGTHS = ['required', 'strong', 'recommended'];
const STRENGTH_WORDS = { required: 'needed', strong: 'strongly recommended', recommended: 'recommended' };
const capitalised = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const several = (params) => [params.anyOf].flat().length > 1;
const asked = (params) => {
  const names = params.all === true ? 'all of {anyOf}' : several(params) ? 'one of {anyOf}' : '{anyOf}';
  if (!has(params.immunity)) return names;
  const withShield = has(params.withShield) ? ` ({withShield} only together with ${several(params) ? 'one of these shields' : 'this shield'})` : '';
  return `${names}, or {immunity}${withShield}`;
};
const needed = (params) => `${capitalised(STRENGTH_WORDS[params.strength])} against {against}: ${asked(params)}.`;
const noStrength = (params) => (STRENGTHS.includes(params.strength) ? null : 'strength');
// A potion that needs a shield is named only beside the immunity, and a set has no shield.
const noTwoWay = (params) => {
  if (has(params.withShield) && !has(params.immunity)) return 'withShield';
  return has(params.immunity) && params.all === true ? 'immunity' : null;
};

// What is asked for where nothing is missing: as a statement, or for a row that only counts
// against some of the monsters, or in one place, as a condition ("If you fight …").
const requiredNote = refusing(
  (params) => noStrength(params) ?? (typeof params.conditional === 'boolean' ? null : 'conditional') ?? noTwoWay(params),
  (params) => (params.conditional
    ? `If you fight {against}: ${asked(params)} ${params.all === true ? 'are' : 'is'} ${STRENGTH_WORDS[params.strength]}.`
    : needed(params)),
);

// What is asked for and was not found. `held`: copies are in the bank and none can be used
// (broken, marked, or ammunition without a weapon that fires it), which is said of copies and
// not of the pieces of a set. `unless` names what frees an account from the row.
const missingRequired = refusing(
  (params) => noStrength(params) ?? (params.held === true && params.all === true ? 'held' : null) ?? noTwoWay(params),
  (params) => {
    const found = params.held === true ? 'None that can be used was found in your synced bank.'
      : params.all === true ? 'Not all of them were found in your synced bank.'
        : several(params) || has(params.immunity) ? NONE_FOUND : 'It was not found in your synced bank.';
    return `${needed(params)} ${found}${has(params.unless) ? ' Not needed with {unless}.' : ''}`;
  },
);

// The tool of a skill (the stage 3b part 2 plan, 4.3): the fastest found, or with `best` the best,
// where the wiki gives no speed two of them differ by. `unknown`: what it needs that is not known of the
// account, which the sentence then says in the place of the level. Without a level the wiki states none.
function skillTool(params) {
  const found = `The ${params.best === true ? 'best' : 'fastest'} {kind} found in your synced bank`;
  if (has(params.unknown)) return `${found}. It needs {unknown}, and whether you have that is not known.`;
  return has(params.level) ? `${found} that your {skill} level allows (level {level}).` : `${found} for {skill}.`;
}

// --- Upgrades (the stage 3b part 2 plan, section 7) --------------------------------------------

const isCountOf = (value) => Number.isInteger(value) && value > 0;
// Where an item is better than what the account has: at so many bosses, and where the wiki's general Slayer
// setup wears it, for Slayer. Without either the count is the parameter that has no value.
const upgradeImproves = refusing(
  (params) => (has(params.slayer) && params.slayer !== true ? 'slayer' : has(params.n) && !isCountOf(params.n) ? 'n' : null),
  (params) => {
    const bosses = has(params.n) || params.slayer !== true ? ` at {n} ${counted(params.n, 'boss', 'bosses')}` : '';
    return `Better than what you have${bosses}${params.slayer === true ? `${bosses === '' ? '' : ' and'} for Slayer` : ''}.`;
  },
);
// What the page leaves out, each with why, in the order of these rows: [parameter, for one, for more].
const HIDDEN_WHY = [
  ['unmet', 'you cannot wear it yet', 'you cannot wear them yet'],
  ['unread', 'GearScape has not read what it needs', 'GearScape has not read what they need'],
  ['unknown', 'the sync does not tell whether you can wear it', 'the sync does not tell whether you can wear them'],
  ['noGoal', 'it cannot be traded and GearScape has no goal that leads to it', 'they cannot be traded and GearScape has no goal that leads to them'],
];
// For an ironman, who trades nothing (ruling 5): no word of trading.
const HIDDEN_WHY_IRON = { noGoal: ['GearScape has no goal that leads to it', 'GearScape has no goal that leads to them'] };
const upgradeHidden = refusing(
  (params) => {
    const given = HIDDEN_WHY.map(([name]) => name).filter((name) => has(params[name]));
    return given.find((name) => params[name] !== 0 && !isCountOf(params[name])) ?? (given.length > 0 && given.every((name) => params[name] === 0) ? given[0] : null);
  },
  (params) => {
    const parts = HIDDEN_WHY.filter(([name]) => isCountOf(params[name]));
    const wordsOf = ([name, one, more]) => (params.ironman === true && Object.hasOwn(HIDDEN_WHY_IRON, name) ? [name, ...HIDDEN_WHY_IRON[name]] : [name, one, more]);
    return `${(parts.length > 0 ? parts : HIDDEN_WHY.slice(0, 1)).map(wordsOf)
      .map(([name, one, more], i) => `{${name}} ${i > 0 ? '' : counted(params[name], 'item is left out ', 'items are left out ')}because ${counted(params[name], one, more)}`)
      .join(', ')}.`;
  },
);

// --- Switches from the bank (the set alternative plan, 5.7, task 2; the amendment's 9.12) ------

// The word a slot is named with in "stands in as the {cls} {slot} switch".
const ROLE_SLOT_WORDS = Object.freeze({
  weapon: 'weapon', shield: 'shield', head: 'helm', body: 'body', legs: 'legs', cape: 'cape', neck: 'amulet', hands: 'gloves', feet: 'boots', ring: 'ring', ammo: 'ammunition',
});
// What a weapon fires from the ammunition slot (AmmoKind of weapons.js), in words.
const AMMO_WORDS = Object.freeze({ arrow: 'arrows', bolt: 'bolts', boltRack: 'bolt racks', javelin: 'javelins', atlatlDart: 'atlatl darts' });
const STYLE_CLASSES = ['melee', 'ranged', 'magic'];
// Why a stand-in stands in, by its kind: the four of a gear switch, then the two of a
// special-attack weapon.
const STAND_IN_WHY = Object.freeze({
  cell: 'the wiki lists it beside {wikiItem} for the {variant} setup of this page.',
  listed: 'the {variant} setup of this page wears it from your synced bank, and the wiki lists it there.',
  row: 'the wiki lists it for the {variant} setup of this page.',
  fill: "the {variant} setup of this page wears it from your synced bank, though the wiki does not list it there.",
});
// The further kinds of the bank's own takeover (takeover.js): of these only `page` names a setup.
const TAKEOVER_WHY = Object.freeze({
  version: 'it is a version of the same item, and may do less.',
  page: 'the {variant} setup of this page wears it from your synced bank.',
  bank: "it is the best one found in your synced bank, by GearScape's estimate.",
});
const ANY_SPECIAL_WHY = "the wiki's gear tables list it as a special-attack weapon for other fights.";
const SPECIAL_WHY = Object.freeze({
  special: 'the wiki lists it for the {variant} setup of this page.',
  carried: 'this setup carries it, and the wiki lists it for the {variant} setup of this page.',
});
// A gear switch names its slot and the setup it comes from; a special-attack weapon the setup.
// A slot, a class or a kind no sentence has is refused, and so is a kind without what it names.
const switchRole = refusing(
  (params) => {
    if (has(params.slot) && !Object.hasOwn(ROLE_SLOT_WORDS, params.slot)) return 'slot';
    if (has(params.cls) && !STYLE_CLASSES.includes(params.cls)) return 'cls';
    if (Object.hasOwn(STAND_IN_WHY, params.kind)) return has(params.slot) && has(params.variant) ? null : 'kind';
    if (Object.hasOwn(TAKEOVER_WHY, params.kind)) return has(params.slot) && (params.kind !== 'page' || has(params.variant)) ? null : 'kind';
    if (params.kind === 'anySpecial') return null;
    return Object.hasOwn(SPECIAL_WHY, params.kind) && has(params.variant) ? null : 'kind';
  },
  (params) => {
    const lead = '{wikiItem} was not found in your synced bank. {chosen} stands in as the ';
    if (Object.hasOwn(SPECIAL_WHY, params.kind)) return `${lead}special-attack weapon: ${SPECIAL_WHY[params.kind]}`;
    if (params.kind === 'anySpecial') return `${lead}special-attack weapon: ${ANY_SPECIAL_WHY}`;
    return `${lead}${has(params.cls) ? '{cls} ' : ''}${ROLE_SLOT_WORDS[params.slot]} switch: ${STAND_IN_WHY[params.kind] ?? TAKEOVER_WHY[params.kind]}`;
  },
);
// Why the wiki's order places a held item higher (betterSwitch.js): the lists that name both, the form it counts as
// or hits as hard as, or the bonus that is higher where the lists do not settle it.
const placedHigher = (params) => (has(params.metric)
  ? `its {metric} is higher ({value}${params.metric === 'magic damage' ? '%' : ''}, against {than}${params.metric === 'magic damage' ? '%' : ''}), and nothing else that counts here is lower`
  : `${has(params.as) ? "it counts as the wiki's {as}, which the wiki places higher" : has(params.like) ? 'it hits as hard as {like}, which the wiki places higher' : 'the wiki places it higher'} in {lists} of the {shared} lists that name both`);
// Whether the counts are whole: both counts of the lists, or the three of a bonus, and not some of each.
const countsWhole = (params) => (has(params.metric)
  ? has(params.value) && has(params.than) && !has(params.lists) && !has(params.shared)
  : has(params.lists) && has(params.shared) && !has(params.value) && !has(params.than));
// What the setup wears of the style an inventory packs gives its slot to another style's gear: what the page's
// setup of that style wears, or a better item of the bank where that setup keeps its own for more than one
// style at once (instead, with the counts of placedHigher()).
const switchSwap = refusing(
  (params) => (!Object.hasOwn(ROLE_SLOT_WORDS, params.slot) ? 'slot' : !STYLE_CLASSES.includes(params.style) ? 'style' : has(params.instead) && !countsWhole(params) ? 'instead' : null),
  (params) => `This setup wears {worn}, so the slot carries your {style} ${ROLE_SLOT_WORDS[params.slot]} instead: {chosen}` + (has(params.instead)
    ? `. The {variant} setup of this page wears {instead} from your synced bank; for {style} alone {chosen} goes before it: ${placedHigher(params)}.`
    : ', which the {variant} setup of this page wears from your synced bank.'),
);
// A gear switch the wiki packs and the bank holds, packed as a better item of the bank (betterSwitch.js). basis:
// 'order' or 'bonus' for a worn slot, of its style (placedHigher()); 'special' for a special-attack weapon whose
// special attack does the same (use, of SPECIAL_USE), which the special-attack lists place higher.
const SPECIAL_USE = Object.freeze({ drain: "lowers the monster's defence", damage: 'hits hard', heal: 'heals', prayer: 'restores prayer', freeze: 'holds the target' });
const switchBetter = refusing(
  // The parameter named is one that holds a value: what no sentence fits is said by it.
  (params) => {
    if (params.basis === 'special') return has(params.use) && !Object.hasOwn(SPECIAL_USE, params.use) ? 'use' : has(params.use) && !has(params.metric) && countsWhole(params) ? null : 'basis';
    if (!['order', 'bonus'].includes(params.basis)) return 'basis';
    if (has(params.slot) && (!Object.hasOwn(ROLE_SLOT_WORDS, params.slot) || ['weapon', 'ammo'].includes(params.slot))) return 'slot';
    if (has(params.cls) && !STYLE_CLASSES.includes(params.cls)) return 'cls';
    return has(params.slot) && has(params.cls) && !has(params.use) && (params.basis === 'bonus') === has(params.metric) && countsWhole(params) ? null : 'basis';
  },
  (params) => (params.basis === 'special'
    ? `The wiki packs {wikiItem}, and your {chosen} goes in its place as the special-attack weapon: its special attack ${SPECIAL_USE[params.use]} as well, and the wiki's special-attack lists place it higher in {lists} of the {shared} that name both.`
    : `The wiki packs {wikiItem}, and your {chosen} goes in its place as the {cls} ${ROLE_SLOT_WORDS[params.slot]} switch: ${placedHigher(params)}.`),
);
// The job of a gear switch is done: by what the setup wears (the wiki's own item, or another), or by
// what is packed already.
const coveredLead = (params) => (params.how === 'worn' || params.why === 'worn'
  ? params.by === params.wikiItem ? 'This setup wears {wikiItem}.' : 'This setup wears {by}, which does the job of {wikiItem}.'
  : '{by} is packed already and does the job of {wikiItem}.');
const covered = refusing((params) => (['worn', 'grid'].includes(params.how) ? null : 'how'), coveredLead);
// A slot with nothing of its own to hold takes more to heal with, and says why it was free.
// A slot of the full trip: why it was free, then what it holds. An item that stands in fills two slots at
// most; a method's item the bank lacks gives up all of its slots. A slot the bank could not fill for the
// wiki's item says why, as a spare slot does: what does its job (by, worn or packed: how), or that the bank
// holds no more.
const TRIP_WHY = {
  free: 'The wiki leaves this slot free.',
  none: '{item} was not found in your synced bank.',
  stand: 'A stand-in for {item} fills two slots at most.',
  method: 'This method needs {item}, which was not found in your synced bank.',
  done: 'The job of {item} is done already.',
  short: 'Your synced bank holds no more {item}.',
  unmatched: 'The wiki lists \u201c{item}\u201d, which GearScape could not match to an item.',
  room: 'The wiki packs food in this slot.',
  packed: 'The wiki gives no inventory for this setup.',
};
const TRIP_WHAT = {
  food: 'Food from your synced bank.',
  restore: 'A prayer restore from your synced bank.',
  boost: 'A boost from your synced bank.',
  protection: 'Protection from your synced bank.',
  out: 'A way out from your synced bank.',
  special: 'The special-attack weapon of this setup, from your synced bank.',
  runes: 'For the runes of your spell, from your synced bank.',
  required: 'Needed for {against}.',
};
// Without why, what several slots hold (the line of the full list for an item packed in more than one).
const tripSlot = refusing(
  (params) => (has(params.why) && !Object.hasOwn(TRIP_WHY, params.why) ? 'why' : !Object.hasOwn(TRIP_WHAT, params.what) ? 'what'
    : has(params.by) && !['worn', 'grid'].includes(params.how) ? 'how' : null),
  (params) => `${!has(params.why) ? '' : params.why === 'done' && has(params.by) ? `${coveredLead({ ...params, wikiItem: params.item }).replaceAll('{wikiItem}', '{item}')} ` : `${TRIP_WHY[params.why]} `}${TRIP_WHAT[params.what]}`,
);
const spare = refusing(
  (params) => {
    if (!['worn', 'grid', 'short', 'none', 'unmatched'].includes(params.why)) return 'why';
    if (['worn', 'grid'].includes(params.why) && !has(params.by)) return 'why';
    return params.why === 'short' && !(has(params.have) && has(params.need)) ? 'why' : null;
  },
  (params) => `${['worn', 'grid'].includes(params.why) ? coveredLead(params)
    : params.why === 'short' ? 'The wiki packs {need} {wikiItem}, and {have} were found in your synced bank.'
      : params.why === 'unmatched' ? 'The wiki lists \u201c{wikiItem}\u201d, which GearScape could not match to an item.'
      : '{wikiItem} was not found in your synced bank, and GearScape knows no stand-in for it there.'} The free slot holds more healing: {chosen}.`,
);
// The next of a class where what stands before it has run out, or is held too little of.
const subShort = refusing(
  (params) => (has(params.have) === has(params.need) ? null : has(params.have) ? 'have' : 'need'),
  (params) => `${has(params.have) ? 'Only {have} of {need} {wikiItem} were found in your synced bank.' : '{wikiItem} was not found in your synced bank.'} {chosen} is the best {clsText} left there.`,
);
// Other goods of the skill for those the wiki packs: of what is found, else of what the cells before it left.
const skillGoods = refusing(
  (params) => (has(params.have) === has(params.need) ? null : has(params.have) ? 'have' : 'need'),
  (params) => `${has(params.have) ? 'Only {have} of {need} {wikiItem} were found in your synced bank.' : '{wikiItem} was not found in your synced bank.'} Of the {noun} ${params.left === true ? 'left' : 'found'} there, {chosen} give the most experience.`,
);
// What each side fires, of which at least one is given and the two differ. With neither the
// sentence keeps the placeholder {fires}, which has no value, and reason() refuses it.
const switchAmmo = refusing(
  (params) => {
    const unknown = ['fires', 'wikiFires'].find((name) => has(params[name]) && !Object.hasOwn(AMMO_WORDS, params[name]));
    if (unknown !== undefined) return unknown;
    return null;
  },
  (params) => {
    const fires = has(params.fires) ? AMMO_WORDS[params.fires] : null;
    const wikiFires = has(params.wikiFires) ? AMMO_WORDS[params.wikiFires] : null;
    if (fires !== null && fires === wikiFires) return `{chosen} fires ${fires}, and the inventory has no free slot for them: bring ${fires} for this switch.`;
    if (fires !== null && wikiFires !== null) return `{chosen} fires ${fires}, where {wikiItem} fires ${wikiFires}: bring ${fires} for this switch.`;
    if (fires !== null) return `{chosen} fires ${fires}, which {wikiItem} does not: bring ${fires} for this switch.`;
    if (wikiFires !== null) return `{chosen} takes no ammunition in the ammunition slot, where {wikiItem} fires ${wikiFires}.`;
    return '{chosen} fires {fires}.';
  },
);

// Why a weapon that was found is passed over for one that is ready: lacks 'ammo', with what it fires, or 'charges'.
const notReady = refusing(
  (params) => (params.lacks === 'charges' || (params.lacks === 'ammo' && Object.hasOwn(AMMO_WORDS, params.fires)) ? null : 'lacks'),
  (params) => (params.lacks === 'charges' ? '{item}: it is not charged.' : `{item}: it fires ${AMMO_WORDS[params.fires]}, and none it can use were found in your synced bank.`),
);
// A weapon that stands in and fires what the bank holds none of.
const switchNoAmmo = refusing(
  (params) => (Object.hasOwn(AMMO_WORDS, params.fires) ? null : 'fires'),
  (params) => `{chosen} fires ${AMMO_WORDS[params.fires]}, and none it can use were found in your synced bank.`,
);

// --- Set tabs (the set alternative plan, 5.7, task 7; the amendment's 9.12) ---------------------

// One set for each tab, and at least one: "set" and "wears it" for one tab, "sets" and "wear
// them" for several.
const setOffered = refusing(
  (params) => ([params.sets].flat().length === [params.tabs].flat().length ? null : 'tabs'),
  (params) => ([params.tabs].flat().length === 1
    ? 'The full {sets} set was found in your synced bank, and the wiki lists its pieces for this setup. The setup {tabs} under More setups wears it.'
    : 'The full {sets} sets were found in your synced bank, and the wiki lists their pieces for this setup. The setups {tabs} under More setups wear them.'),
);

// --- Void with switches (the set alternative plan, 5.7, task 8; the amendment's 9.12) ----------

// A list of combat classes, each one of the three, as "ranged" or "magic and ranged" says them.
const noStyles = (name) => (params) => ([params[name]].flat().every((style) => STYLE_CLASSES.includes(style)) ? null : name);
// What a switch GearScape adds is, by its part: the weapon of a class the wiki's inventory lacks,
// the ammunition that weapon fires, the shield worn with it. `weapon` names the weapon of the
// ammunition and of the shield; of the weapon itself there is none to name.
const SWITCH_STYLE_WHY = Object.freeze({
  weapon: "{item}: the switch for {style}, the weapon the {variant} setup of this page wears from your synced bank. The wiki's inventory has no {style} weapon.",
  ammo: '{item}: the switch for {style}, the ammunition {weapon} fires in the {variant} setup of this page.',
  shield: '{item}: the switch for {style}, the shield the {variant} setup of this page wears with {weapon}.',
});
const switchStyle = refusing(
  (params) => {
    if (!STYLE_CLASSES.includes(params.style)) return 'style';
    if (!Object.hasOwn(SWITCH_STYLE_WHY, params.part)) return 'part';
    return params.part === 'weapon' && has(params.weapon) ? 'weapon' : null;
  },
  (params) => SWITCH_STYLE_WHY[params.part],
);
// How many switches GearScape adds (n), how many of the wiki's items they push below the grid (m)
// and how many of the switches do not fit either (k, at least 1 and at most n where given). Where
// no wiki item gave up its slot (m = 0) the sentence is of the switches alone, and k is needed.
const switchesOverflow = refusing(
  (params) => {
    if (!(Number.isInteger(params.n) && params.n >= 1)) return 'n';
    if (!(Number.isInteger(params.m) && params.m >= 0)) return 'm';
    if (has(params.k) && !(Number.isInteger(params.k) && params.k >= 1 && params.k <= params.n)) return 'k';
    return params.m === 0 && !has(params.k) ? 'm' : null;
  },
  (params) => {
    const { n, m, k } = params;
    const are = (count) => counted(count, 'is', 'are');
    const doNot = (count) => counted(count, 'does not', 'do not');
    const switches = (count) => counted(count, 'switch', 'switches');
    if (m === 0) {
      const which = k === n ? `The {n} ${switches(n)} GearScape adds` : `{k} of the {n} ${switches(n)} GearScape adds`;
      return `${which} ${doNot(k)} fit in the 28 slots of the wiki's inventory and ${are(k)} listed below the grid.`;
    }
    const first = `The {n} ${switches(n)} GearScape adds ${counted(n, 'takes the first slot', 'take the first slots')} of the inventory, so {m} ${counted(m, 'item', 'items')} of the wiki's inventory ${doNot(m)} fit in its 28 slots. ${counted(m, 'It is', 'They are')} listed below the grid.`;
    return has(k) ? `${first} {k} ${switches(k)} ${doNot(k)} fit either and ${are(k)} listed there too.` : first;
  },
);

// --- The sentences of a Wilderness setup (the Wilderness spec's section 6, its plan's 5.4) -----

// The items kept on a death, as the settings offer them (ruling 5): a form for each. An item is
// meant to be kept only where something is.
const KEPT_FORMS = [3, 4, 1, 0];
const KEPT_SOME = [3, 4, 1];
const keptRefused = (forms) => (params) => (forms.includes(params.kept) ? null : 'kept');
// "one of the 3 most valuable items", or for 1 "the most valuable item" (D14).
const mostValuable = (params) => (params.kept === 1 ? 'the most valuable item' : 'one of the {kept} most valuable items');
const NEVER_SWAPPED = ' The weapon is never swapped for a cheaper one.';
// The ammunition a weapon fires under the rule (the stage 3b part 1 plan, D2): held to the limit for
// a stack of AMMO_STACK of select.js.
const AMMO_HELD = ' Ammunition is picked so that 100 of it cost {limit} gp or less where such is found.';
const LOST_FOR_GOOD = 'GearScape never brings what the wiki says is lost for good when a player kills you above level 20 Wilderness.';
const IN_INVENTORY = 'In your inventory it counts among your most valuable items';

const wildernessBoss = refusing(
  (params) => {
    if (!['in', 'approach'].includes(params.zone)) return 'zone';
    return has(params.maxLevel) && params.maxLevel < params.minLevel ? 'maxLevel' : null;
  },
  (params) => {
    const attack = ', where other players can attack you.';
    const what = params.place === true ? 'this' : 'this boss';
    if (params.zone === 'approach' && params.place === true) return `The wiki says the way there leads through level {minLevel} Wilderness${attack}`;
    if (params.zone === 'approach') return `The wiki says this boss's lair is outside the Wilderness and is reached only through level {minLevel} Wilderness${attack}`;
    if (!has(params.maxLevel)) return `The wiki places ${what} in level {minLevel} Wilderness or deeper${attack}`;
    if (params.maxLevel === params.minLevel) return `The wiki places ${what} in level {minLevel} Wilderness${attack}`;
    return `The wiki places ${what} in level {minLevel} to {maxLevel} Wilderness${attack}`;
  },
);

// required (review, D26): the items of slots a row of required items locks, worn over the limit
// and not kept. With nothing kept the weapon too is held to the limit where a weapon of the wiki's
// list is found under it (the stage 3b part 1 plan, D1); with something kept it is never swapped.
const riskMode = refusing(keptRefused(KEPT_FORMS), (params) => {
  const required = has(params.required);
  if (params.kept === 0) {
    return `Picked for risk: nothing is kept with this setting, so everything you wear${required ? ', apart from {required}, which this setup needs,' : ''} costs {limit} gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does.${AMMO_HELD}`;
  }
  const apart = required ? 'apart from {required}, which this setup needs, ' : '';
  const most = params.kept === 1 ? 'at most 1 item of this setup costs' : 'at most {kept} items of this setup cost';
  return `Picked for risk: ${apart}${most} more than {limit} gp to lose, and everything else you wear costs {limit} gp or less.${NEVER_SWAPPED}${AMMO_HELD}`;
});

// Why a task must be done in the Wilderness: who gave it, else where it is (the stage 3b part 1
// plan, D3). With neither the sentence of the master is chosen, and its open {master} refuses it.
const wildernessTask = (params) => (has(params.master) || !has(params.location)
  ? '{master} assigned this task, so it must be done in the Wilderness.'
  : 'This task is for {location}, so it must be done in the Wilderness.');

// gp 0 (review, finding 13): "about 0 gp is lost" said that a loss was rounded away.
const riskTotal = refusing(keptRefused(KEPT_FORMS), (params) => {
  const most = params.kept === 1 ? 'most valuable item' : '{kept} most valuable items';
  if (params.gp === 0) {
    return params.kept === 0
      ? "If another player kills you, nothing is lost at GearScape's prices: what you wear and carry here costs 0 gp to lose."
      : `If another player kills you, nothing is lost at GearScape's prices: the ${most} ${params.kept === 1 ? 'is' : 'are'} kept, and the rest of what you wear and carry here costs 0 gp to lose.`;
  }
  const lost = "If another player kills you, about {gp} gp is lost at GearScape's prices: everything you wear and carry here";
  return params.kept === 0 ? `${lost}.` : `${lost} but the ${most}.`;
});

// What GearScape lacks for an item whose loss is not known (riskOf() basis 'unknown'): traded, a
// version of its page can be traded and has no price in the prices dataset (review, the open
// wording of task 4); else it cannot be traded. With the game's value where it has one.
const unknownItem = (params) => {
  if (params.traded === true) return has(params.value) ? 'GearScape has no price and no wiki rule for it' : 'GearScape has no price, no wiki rule and no value for it';
  return has(params.value) ? 'it cannot be traded and GearScape has no wiki rule for it' : 'it cannot be traded, and GearScape has neither a wiki rule nor a value for it';
};
// The loss line of such an item: in bank mode "Not counted" in the figure; in Recommended mode,
// which has no figure, what is known of it alone.
const lossUnknown = byMode(
  (params) => `Not counted: ${unknownItem(params)}.${has(params.value) ? ' The game values it at {value} gp.' : ''}`,
  (params) => `${capitalised(unknownItem(params))}.${has(params.value) ? ' The game values it at {value} gp.' : ''}`,
);

// What is lost for good and worn (RISK_GONE_WORN), one item or several; figure false (review,
// finding 10): without prices there is no figure, and the death table alone says it.
const goneWorn = (params) => {
  const one = [params.items].flat().length === 1;
  const [it, is] = one ? ['it', 'is'] : ['they', 'are'];
  const rule = `the wiki says ${it} ${is} lost for good when a player kills you above level 20 Wilderness and ${it} ${is} not among the items kept, unless ${it} ${is} locked with a Trouver parchment.`;
  return params.figure === false ? `{items}: ${rule}` : `Not in that figure: {items}. ${capitalised(rule)}`;
};

// The special-attack weapons left in the bank for one cause, one weapon or several (review,
// finding 8). unknown: no price, no wiki rule and no value under the limit, said without "cannot be
// traded", which is not known of a weapon of a page that is traded (the open wording of task 4).
const specialLeft = by('cause', Object.fromEntries(['limit', 'order', 'gone', 'unknown'].map((cause) => [cause, (params) => {
  const one = [params.items].flat().length === 1;
  const left = 'Left in the bank: {items}.';
  if (cause === 'gone') return `${left} ${LOST_FOR_GOOD}`;
  const count = one ? 'it would count' : 'they would count';
  if (cause === 'limit') return `${left} In your inventory ${count} among your most valuable items, and ${one ? 'it costs' : 'each costs'} more than {limit} gp to lose.`;
  if (cause === 'order') return `${left} In your inventory ${count} among your most valuable items, and ${one ? 'it is' : 'each is'} worth nearly as much as an item meant to be kept, so the game might keep it instead.`;
  const them = one ? 'it' : 'them';
  return `${left} GearScape has no price for ${them}, no wiki rule for what a player kill does to ${them} and no value for ${them} of {limit} gp or less.`;
}])));

// A gain is said with its bonus, and the item it is measured over only with a gain.
const riskKept = refusing(
  (params) => {
    if (!KEPT_SOME.includes(params.kept)) return 'kept';
    if (has(params.gain) !== has(params.metric)) return has(params.gain) ? 'gain' : 'metric';
    return has(params.over) && !has(params.gain) ? 'over' : null;
  },
  (params) => {
    const kept = `Meant to be kept: at GearScape's prices it is ${mostValuable(params)} of this setup.`;
    if (!has(params.gain)) return kept;
    const gain = `{gain}${params.metric === 'magic damage' ? '%' : ''}`;
    return has(params.over)
      ? `${kept} It gives ${gain} more {metric} than {over}, which this slot would hold under your limit.`
      : `${kept} It gives ${gain} {metric}, and nothing found for this slot is under your limit.`;
  },
);

// role 'required' (review, D26): an item of a slot a row of required items locks. role
// 'cheapest' (the stage 3b part 1 plan, D1): with nothing kept, the weapon of the wiki's list found
// that costs least to lose, where every one found costs more than the limit. role 'cheapestFill'
// (the review of its built work, finding 1): with nothing kept and no weapon of the list found, the
// weapon found that this setup can use and that costs least to lose, where none costs the limit or
// less. cheaper, cheaperGp
// (with limit): the weapon the rule would wear under the limit (review of the built work, finding
// 5), named beside a weapon that is kept by none of the places, which is not swapped for it.
const weaponUnkept = refusing(
  (params) => {
    if (has(params.role) && !['required', 'cheapest', 'cheapestFill'].includes(params.role)) return 'role';
    if (has(params.cheaper) !== has(params.cheaperGp)) return has(params.cheaper) ? 'cheaper' : 'cheaperGp';
    return has(params.cheaper) && (has(params.role) || !has(params.limit)) ? 'cheaper' : null;
  },
  (params) => {
    const unkept = '{item} is not among the items kept with this setting.';
    if (params.role === 'required') {
      return `${unkept} It is worn because this setup needs it, and nothing found for its slot that does the same costs {limit} gp or less to lose. About {gp} gp of the figure is {item}.`;
    }
    if (params.role === 'cheapest') {
      return "Nothing is kept with this setting, and no weapon of the wiki's list for this setup that was found in your synced bank costs {limit} gp or less to lose, so GearScape picks the one that costs least: {item}. About {gp} gp of the figure is the weapon.";
    }
    if (params.role === 'cheapestFill') {
      return "Nothing is kept with this setting, no weapon of the wiki's list for this setup was found in your synced bank, and no weapon found that this setup can use costs {limit} gp or less to lose, so GearScape picks the one that costs least: {item}. About {gp} gp of the figure is the weapon.";
    }
    const weapon = `${unkept} About {gp} gp of the figure is the weapon.`;
    return has(params.cheaper)
      ? `${weapon} Of the weapons found in your synced bank that this setup can use and that cost {limit} gp or less to lose, GearScape would pick {cheaper} (about {cheaperGp} gp).`
      : weapon;
  },
);

// What is known of an item in the inventory (review, finding 11): a loss (gp), the game's value
// of an item without a rule (value), neither, or that it is lost for good (gone). One of them.
// traded: an item of unknown loss that can be traded and has no price (unknownItem()).
const invItem = refusing(
  (params) => {
    if (has(params.gone) && (params.gone !== true || has(params.gp) || has(params.value))) return 'gone';
    if (has(params.traded) && (params.traded !== true || has(params.gp) || has(params.gone))) return 'traded';
    return has(params.gp) && has(params.value) ? 'value' : null;
  },
  (params) => {
    if (params.gone === true) return `{item}: ${LOST_FOR_GOOD} ${IN_INVENTORY}.`;
    if (has(params.gp)) return `{item} costs about {gp} gp to lose, more than your limit of {limit} gp. ${IN_INVENTORY} and can take the place of one that is meant to be kept.`;
    if (params.traded === true) {
      return has(params.value)
        ? `{item}: GearScape has no price for it and no wiki rule for what a player kill does to it, and the game values it at {value} gp, more than your limit of {limit} gp. ${IN_INVENTORY} and can take the place of one that is meant to be kept.`
        : '{item}: GearScape has no price, no wiki rule and no value for it. In your inventory it may count among your most valuable items and take the place of one that is meant to be kept.';
    }
    if (has(params.value)) {
      return `{item} cannot be traded, GearScape has no wiki rule for what a player kill does to it, and the game values it at {value} gp, more than your limit of {limit} gp. ${IN_INVENTORY} and can take the place of one that is meant to be kept.`;
    }
    return '{item} cannot be traded, and GearScape has neither a wiki rule nor a value for it. In your inventory it may count among your most valuable items and take the place of one that is meant to be kept.';
  },
);

// --- The sentences of progress (the stage 3b part 1 plan, 5.8; the amendment's 9.11) ---------

// A list of at most three names and the count of the rest, as a row passes it (5.8): "{items}"
// with ", and {more} more" behind it where more is given. A more that is no whole number above 0
// is refused: a row with nothing more to say passes none.
const moreRefused = (params) => (!has(params.more) || (Number.isInteger(params.more) && params.more > 0) ? null : 'more');
const withMore = (before, after) => refusing(moreRefused, (params) => `${before}{items}${has(params.more) ? ', and {more} more' : ''}${after}`);

// Whether a done state is not known, by the kind of goal (D11, D18).
const STATE_UNKNOWN = {
  quest: 'Whether you have done this quest is not known: the sync gives no state for it. Set its state if you know it.',
  diary: 'Whether this tier is done is not known: the sync gives no diary tiers for this account. Mark it if it is done.',
  unlock: 'Whether your account has this is not known: the sync does not say. Mark it if you have it.',
};

// GOAL_WHY of the form terms: the parts of the score a row stands by (D12), each a fixed phrase,
// in this order. One of met, close and far always stands: how near the account is to the step.
// advice and caution (the review of stage 3b part 1, finding 6): every requirement is met, and what
// keeps the step out of Do now.
const WHY_TERMS = ['met', 'close', 'far', 'advice', 'caution', 'leads', 'rate', 'learn', 'weight', 'quick', 'points'];
const WHY_READINESS = ['met', 'close', 'far', 'advice', 'caution'];
const whyPart = (term, params) => ({
  met: 'every requirement is met',
  close: 'most of what it needs is met',
  far: 'much of what it needs is not met yet or not known',
  advice: "every requirement is met, but the wiki's advice for it is not met or not confirmed yet",
  caution: 'every requirement is met, but the boss list shows it under Caution',
  leads: params.n === 1 ? 'it is needed for 1 other step' : 'it is needed for {n} other steps',
  rate: "the wiki's guide gives about {gp} gp an hour",
  learn: 'it is on the next tier of the Bossing Ladder with a boss you are ready for and have not killed',
  weight: 'GearScape counts it among the most useful milestones',
  quick: has(params.length) ? 'it is a {length} quest' : 'it takes little time',
  points: '{need} points take you to the next tier',
}[term]);
// "a, b and c"; "a and b"; "a".
const joinedParts = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);
const termsOf = (params) => [params.terms].flat().filter((term) => term !== undefined && term !== null);
const SEATS = {
  diary: 'Kept among the first ten so that a diary tier is shown.',
  ca: 'Kept among the first ten so that the next Combat Achievement tier is shown.',
};
// The parameter at fault is one that has a value (faults() names it); where the one a form needs
// is missing, the form is.
const goalWhy = refusing(
  (params) => {
    if (!['terms', 'capped', 'seat'].includes(params.form)) return 'form';
    if (params.form === 'seat') {
      if (has(params.terms)) return 'terms';
      return Object.hasOwn(SEATS, params.seat) ? null : has(params.seat) ? 'seat' : 'form';
    }
    if (params.form === 'capped') return has(params.terms) ? 'terms' : has(params.seat) ? 'seat' : null;
    if (has(params.seat)) return 'seat';
    if (!has(params.terms)) return 'form';
    const terms = termsOf(params);
    // The terms in their order, each once, with exactly one of how near the account is, and not
    // both quick and points.
    const ordered = terms.every((term, i) => WHY_TERMS.includes(term) && (i === 0 || WHY_TERMS.indexOf(terms[i - 1]) < WHY_TERMS.indexOf(term)));
    if (!ordered || terms.filter((term) => WHY_READINESS.includes(term)).length !== 1) return 'terms';
    return terms.includes('quick') && terms.includes('points') ? 'terms' : null;
  },
  (params) => {
    if (params.form === 'capped') return 'It would stand higher, but the first ten hold at most three steps of one kind.';
    if (params.form === 'seat') return SEATS[params.seat];
    return `Stands here because ${joinedParts(termsOf(params).map((term) => whyPart(term, params)))}.`;
  },
);

// QUEST_ITEM (the stage 3b part 1 plan, 5.8): one item a quest needs, by what was found of it.
// found and partial say how many were found (at least one); partial also how many are needed,
// which is more; notFound and unknown give no count, since nothing was found.
const ITEM_STATUSES = {
  found: '{text}: {have} found in your synced bank.',
  partial: '{text}: {have} of {need} found in your synced bank.',
  notFound: '{text}: not found in your synced bank.',
  unknown: '{text}: whether it is in your synced bank is not known.',
};
const questItem = refusing(
  (params) => {
    if (!Object.hasOwn(ITEM_STATUSES, params.status)) return 'status';
    const counts = params.status === 'found' || params.status === 'partial';
    if (has(params.have) && (!counts || !(params.have > 0))) return 'have';
    if (params.status === 'partial' && has(params.have) && has(params.need) && params.need <= params.have) return 'need';
    return null;
  },
  (params) => ITEM_STATUSES[params.status],
);

// DIARY_GAP (D15, 5.8): what a diary tier still misses, each count a whole number of at least 0.
// levels: the levels short summed over the skills short, skills: how many skills they are in;
// other: unmet requirements that are neither a quest nor a level (a combat level, quest points, a
// kill, an item); xp: the experience still needed, only where every short skill's is known.
const GAP_COUNTS = ['quests', 'levels', 'skills', 'other', 'unknown'];
const diaryGap = refusing(
  (params) => {
    const bad = GAP_COUNTS.find((name) => has(params[name]) && !(Number.isInteger(params[name]) && params[name] >= 0));
    if (bad !== undefined) return bad;
    if (has(params.levels) && has(params.skills) && ((params.levels > 0) !== (params.skills > 0) || params.skills > params.levels)) return 'skills';
    if (has(params.xp) && !(params.levels > 0 && params.xp > 0)) return 'xp';
    return null;
  },
  (params) => {
    const parts = [];
    if (params.quests > 0) parts.push(params.quests === 1 ? '1 quest' : '{quests} quests');
    if (params.other > 0) parts.push(params.other === 1 ? '1 other requirement' : '{other} other requirements');
    if (params.levels > 0) {
      parts.push(`${params.levels === 1 ? '1 level' : '{levels} levels'}${params.skills === 1 ? ' in 1 skill' : ' across {skills} skills'}${has(params.xp) ? ', {xp} experience in all' : ''}`);
    }
    const unknown = params.unknown > 0 ? (params.unknown === 1 ? ' 1 requirement is not known.' : ' {unknown} requirements are not known.') : '';
    if (parts.length === 0) return `${params.unknown > 0 ? 'Nothing known is missing.' : 'Nothing is missing.'}${unknown}`;
    return `Still missing: ${parts.join(', ')}.${unknown}`;
  },
);

// SAME_FORM: the style in which two forms of an item do the same, and where they work at all.
const IN_STYLE = { melee: 'in melee', ranged: 'with Ranged', magic: 'with Magic' };
const SAME_WHERE = { task: 'on a Slayer task', undead: 'against the undead' };

// CA_TASK_DONE: true, false, or not given where the exporter's task list does not say.
const caTaskDone = refusing(
  (params) => (!has(params.done) || typeof params.done === 'boolean' ? null : 'done'),
  (params) => (params.done === true ? 'Done.' : params.done === false ? 'Not done yet.' : 'Whether you have done it is not known.'),
);

// code: [provenance, severity, required parameters, optional parameters, sentence].
// The sentences are those of the amendment, word for word. A sentence is text with {placeholders},
// or a function of the parameters that returns such text, or null when no value of its selector
// fits. Parameters that are not placeholders choose the sentence or travel with the reason.
const CATALOGUE = {
  // 9.1 Primary pick reasons (one per slot)
  WIKI_TOP: ['WIKI', 'info', '', '', "The wiki's first choice for this slot."],
  WIKI_RANK: ['WIKI', 'info', 'row of tier', 'betterNotFound', (params) =>
    'Wiki choice {row} of {of} for this slot.' +
    (has(params.betterNotFound) ? ' Not found in your synced bank: {betterNotFound}.' : '') +
    (params.tier > 1 ? ' It is preference {tier} within that row.' : '')],
  // A lesser form of a listed item, which does less of the same (lesserForms.js). other: the listed one.
  LESSER_FORM: ['RULE', 'info', 'other row of', 'betterNotFound', (params) =>
    'A lesser form of {other}, wiki choice {row} of {of} for this slot.' +
    (has(params.betterNotFound) ? ' Not found in your synced bank: {betterNotFound}.' : '')],
  // A held item the list does not name, worn in the place of one it names further down (better.js).
  // as: the name the wiki's lists know it by, where that is not its own. No list names a max cape. like: the
  // upgraded form it was counted for, which hits no harder. through, throughRow: the item of a higher row of the
  // list, and that row, where the lists were counted for that one.
  WIKI_ABOVE: ['RULE', 'info', 'other row of lists shared', 'as like through throughRow', (params) =>
    "Not on the wiki's list for this setup. Worn instead of wiki choice {row}, {other}: " +
    (has(params.as) ? "it counts as the wiki's {as}, which the wiki places higher" : has(params.like) ? 'it hits as hard as {like}, which the wiki places higher' : 'the wiki places it higher') +
    (has(params.through) ? ' than its choice {throughRow} here, {through},' : '') +
    ' in {lists} of the {shared} lists that name both.'],
  // The same where the wiki's lists do not settle it, and the bonuses do. metric: the bonus that is higher,
  // as slotMetric() of fill.js names it; value, than: of the item worn, and of the one it replaces.
  HELD_BETTER: ['ESTIMATE', 'info', 'other row of metric value than', '', (params) => {
    const unit = params.metric === 'magic damage' ? '%' : '';
    return "Not on the wiki's list for this setup. Worn instead of wiki choice {row}, {other}:" +
      ` its {metric} is higher ({value}${unit}, against {than}${unit}), and nothing else that counts here is lower.`;
  }],
  // noList: true for the weapon of a table that has no weapon list at all. limit: the slot of a
  // Wilderness setup is filled from what costs at most the limit to lose (W§6.4).
  FILL_STAT: ['ESTIMATE', 'info', 'basis', 'other lists shared as cls a s t metric value noList limit', by('basis', {
    // `lists` counts weapon lists, of which a page can have several. Neither weapon stands on
    // a list of this setup (both are fills), so every one of them is another list.
    wikiOrder: (params) => `${unlisted(params)} Chosen because the wiki places it above {other} in {lists} of its other weapon lists.`,
    index: (params) => `${unlisted(params)} Estimated as the strongest {cls} weapon found in your synced bank that this setup can use` +
      ` (attack bonus {a}, strength bonus {s}, speed {t} ${counted(params.t, 'tick', 'ticks')}).`,
    magicOrder: (params) => `${unlisted(params)} Chosen by GearScape's fixed order of magic weapons.`,
    // Said of the items that may fill the slot, not of the whole bank: a piece of a set, task
    // headgear off task and an item of the slot's own wiki list can have more. Magic damage is
    // a percentage.
    // The Wilderness rule with nothing kept, where no weapon found costs the limit or less (the
    // review of stage 3b part 1, finding 1): the fill that costs least to lose, not the strongest.
    leastLoss: (params) => `${unlisted(params)} Of the weapons found in your synced bank that this setup can use, the one that costs least to lose, since none costs {limit} gp or less.`,
    slotStat: (params) => `${unlisted(params)} Highest {metric} among the items found in your synced bank that this setup can use` +
      (has(params.limit) ? ' and that cost {limit} gp or less to lose' : '') +
      ` ({value}${params.metric === 'magic damage' ? '%' : ''}).`,
    // The best by its bonus gave way to one the wiki places higher (better.js). as: as of WIKI_ABOVE.
    slotOrder: (params) => `${NOT_ON_LIST} Chosen because ${has(params.as) ? "it counts as the wiki's {as}, which the wiki places" : 'the wiki places it'}` +
      ' above {other} in {lists} of the {shared} lists that name both.',
  })],
  REQUIRED: ['RULE', 'info', 'against strength', '', by('strength', {
    required: 'Required against {against}.',
    strong: 'Strongly recommended against {against}.',
    recommended: 'Recommended against {against}.',
  })],
  SET_PIECE: ['WIKI', 'info', 'set', '', 'Part of the {set} set, which was found complete in your synced bank.'],
  AMMO_FOR_WEAPON: ['WIKI', 'info', 'weapon row of', '', 'Ammunition for {weapon}. Wiki choice {row} of {of}.'],
  // A stack the list does not name, worn for plain ammunition it does (ammunition.js).
  AMMO_ABOVE: ['ESTIMATE', 'info', 'weapon other row of value than', '', "Ammunition for {weapon}, not on the wiki's list for this setup. Worn instead of wiki choice {row}, {other}: its ranged strength is higher ({value}, against {than})."],
  KEEP_EMPTY: ['RULE', 'info', 'why', 'weapon limit skill requirement have shield', by('why', {
    twoHanded: 'Empty: {weapon} is two-handed.',
    noneFound: 'Empty: nothing for this slot was found in your synced bank.',
    notNeeded: 'Empty: {weapon} needs no ammunition, and no blessing was found in your synced bank.',
    noAmmo: 'Empty: no ammunition that {weapon} can use was found in your synced bank.',
    nothingUseful: 'Empty: nothing found in your synced bank would help in this slot.',
    // A weapon was kept out only because what the monsters are is not known: it may help.
    notKnown: 'Empty: nothing found in your synced bank is known to help in this slot.',
    wikiNone: 'Empty: the wiki leaves this slot empty for this setup.',
    // A Wilderness setup (W§6.4): nothing found may be worn here under the limit.
    riskLimit: 'Empty: nothing found for this slot in your synced bank may be worn under your limit of {limit} gp.',
    // A skilling setup (the stage 3b part 2 plan, section 7): nothing of the skill was found for the
    // slot, the user marked what was, or its tool is carried.
    noHelp: 'Empty: nothing found in your synced bank helps {skill} in this slot.',
    // At a place and a boss, where what helps the skill elsewhere may be held and help nothing.
    noHelpHere: 'Empty: nothing found for this slot in your synced bank helps here.',
    marked: 'Empty: you marked the {weapon} as something you cannot use.',
    toolCarried: (params) => (has(params.requirement)
      ? 'Empty: wielding the {weapon} needs {requirement} and you have {have}, so it is carried.'
      : has(params.shield)
        ? 'Empty: the {weapon} takes both hands and the {shield} is worn, so it is carried.'
        : 'Empty: the {weapon} cannot be wielded, so it is carried.'),
  })],
  // A weapon the wiki lists for its special attack, worn as the main weapon. It is on a list of
  // the setup, so FILL_STAT ("not on the wiki's list") would be false of it. Which of the found
  // weapons it is, is an estimate like any fill.
  SPECIAL_MAIN: ['ESTIMATE', 'info', 'why', '', by('why', {
    noneFound: `${ON_SPECIAL_LIST} Worn as the main weapon because none of the listed main weapons was found in your synced bank.`,
    passedOver: `${ON_SPECIAL_LIST} Worn as the main weapon because the listed main weapons found in your synced bank were passed over.`,
  })],
  // Reserved for stage 2b: listed, but it has no sentence and reason() refuses it.
  FILL_DPS: ['ESTIMATE', 'info', '', '', null],

  // 9.2 Details (zero or more per slot)
  WIKI_EQUIVALENT: ['RULE', 'info', 'ownedName wikiName', '', "Your {ownedName} counts as the wiki's {wikiName}."],
  // A form of an item that does in a style what the one the wiki lists does (lesserForms.js).
  SAME_FORM: ['RULE', 'info', 'ownedName wikiName cls where', '', refusing(
    (params) => (!Object.hasOwn(IN_STYLE, params.cls) ? 'cls' : Object.hasOwn(SAME_WHERE, params.where) ? null : 'where'),
    (params) => `Your {ownedName} counts as the wiki's {wikiName}: ${SAME_WHERE[params.where]} it gives the same bonus ${IN_STYLE[params.cls]}.`,
  )],
  WIKI_EQUAL_ALT: ['WIKI', 'info', 'others', '', 'The wiki lists it as equal to {others}.'],
  ALTERNATIVE: ['WIKI', 'info', 'item kind row of', '', by('kind', {
    twoHanded: 'Alternative: {item} (two-handed), wiki choice {row} of {of}.',
    oneHanded: 'Alternative: {item} (one-handed with a shield), wiki choice {row} of {of}.',
    notLabel: 'Alternative: {item} (not what this setup is written for), wiki choice {row} of {of}.',
  })],
  TWO_HANDED_CHOICE: ['RULE', 'info', 'other rule', '', by('rule', {
    shieldFound: 'Chosen over the two-handed {other} because a listed shield was found in your synced bank.',
    noShieldFound: 'Chosen over the one-handed {other} because no listed shield was found in your synced bank.',
  })],
  EFFECT: ['WIKI', 'info', 'effectText', '', '{effectText}'],
  NOTE_WIKI: ['WIKI', 'info', 'text', '', 'Wiki note: {text}'],
  OTHER_CANDIDATES: ['ESTIMATE', 'info', 'items', '', 'Next by the same estimate: {items}.'],
  // A walk with one set forced on (the set alternative plan, 5.7, task 6; §9.12). The companion
  // weapon a set pays off with, and an enhancer a note of the table asks for, keep their wiki
  // reason and say why they are worn; `item` names the piece whose note asks for the enhancer.
  SET_COMPANION: ['WIKI', 'info', 'set need', 'item', by('need', {
    weapon: 'Worn for the {set} set, whose bonus the wiki gives only with this weapon.',
    noted: "Worn with the {set} set, as the wiki's note on {item} for this setup asks.",
  })],
  // A piece of a group of two (Elite void top, Void knight top) worn where the list names the other.
  SET_PIECE_FOR: ['RULE', 'info', 'ownedName wikiName set', '', "Your {ownedName} counts for the {set} set in the place of the wiki's {wikiName}."],

  // A Slayer helmet worn where a row of required items locks the head slot and also names a plain item
  // that protects (the rulings of the full trip, A3). It is not said of a bonus: off a task there is none.
  HELMET_PROTECTS: ['RULE', 'info', 'helmet against item', '', 'The {helmet} protects against {against}, so this setup needs no {item}.'],

  // 9.3 Skip reasons (attached to passed-over items)
  NOT_FOUND: ['ACCOUNT', 'info', 'item', '', '{item}: not found in your synced bank.'],
  SKIP_CANT_WEAR: ['ACCOUNT', 'info', 'item requirement have', '', '{item}: needs {requirement}. You have {have}.'],
  SKIP_NOT_ON_TASK: ['ACCOUNT', 'info', 'item state', 'task', by('state', {
    other: '{item}: only works on a matching Slayer task. Your task is {task}.',
    none: '{item}: only works on a Slayer task. You have none.',
    unknown: '{item}: only works on a matching Slayer task. Your task is not known.',
    // The setup is for a task the account is not known to be on (forTask() of bosses/onTask.js).
    setup: (params) => `{item}: only works on a matching Slayer task. This setup is for ${articleOf(params.task)}{task} task.`,
  })],
  SKIP_CONDITION: ['WIKI', 'info', 'item text', '',
    '{item}: the wiki lists it with the note \u201c{text}\u201d, which does not apply to this setup.'],
  SKIP_SET_INCOMPLETE: ['ACCOUNT', 'info', 'item set missing', '',
    '{item}: only useful with the full {set} set. Not found in your synced bank: {missing}.'],
  // True of a tie, the common case (the set alternative plan, D20): a set is worn only where it
  // raises the coverage. `tab` names the set tab of the table where one is offered (5.7, task 7).
  SKIP_SET_NOT_USED: ['RULE', 'info', 'item set', 'tab', plus(
    "{item}: with the {set} set the wiki's list is covered no better than with the items chosen here.",
    'tab',
    ' The setup “{tab}” wears the full set.',
  )],
  SKIP_BROKEN: ['ACCOUNT', 'info', 'item', '', '{item}: the copy in your synced bank is broken. Repair it to use it.'],
  SKIP_MARKED_UNUSABLE: ['ACCOUNT', 'info', 'item', '', '{item}: you marked it as something you cannot use.'],
  SKIP_TWO_HANDED: ['RULE', 'info', 'item shield against', '',
    '{item}: two-handed, and {shield} is needed against {against}.'],
  SKIP_LABEL: ['WIKI', 'info', 'item label', '', '{item}: the wiki wrote this setup for {label}.'],
  // A weapon without its ammunition or its charges, where another is ready. fires: an AmmoKind.
  SKIP_NOT_READY: ['ACCOUNT', 'info', 'item lacks', 'fires', notReady],
  SKIP_AMMO_KIND: ['RULE', 'info', 'item weapon', '', '{item}: {weapon} cannot use it.'],
  // `rule` is the sentence of a row of the condition table, for an item that row passes over
  // where the wiki wrote no note of its own that could be quoted.
  SKIP_RULE: ['RULE', 'info', 'item rule', '', '{item}: {rule}'],

  // 9.4 Warnings on a picked item
  VARIANT_UNCHARGED: ['ACCOUNT', 'warn', 'item version', '', 'Your {item} is {version}. Make it ready before use.'],
  VARIANT_DEGRADED: ['ACCOUNT', 'warn', 'item version', '', 'Your {item} is degraded ({version}).'],
  LOW_QTY: ['ACCOUNT', 'warn', 'item qty', '', 'Only {qty} {item} found in your synced bank.'],
  WEAPON_NO_AMMO: ['ACCOUNT', 'warn', 'weapon fires', '', refusing(
    (params) => (Object.hasOwn(AMMO_WORDS, params.fires) ? null : 'fires'),
    (params) => `{weapon} fires ${AMMO_WORDS[params.fires]}, and none it can use were found in your synced bank.`,
  )],
  AMMO_TIER_UNVERIFIED: ['RULE', 'warn', 'ammo weapon', '', 'GearScape has not checked that {weapon} can fire {ammo}.'],
  // A weapon worn as on any table where a weapon row of the task counts and nothing of it was
  // found (the row's MISSING_REQUIRED is among the blockers): it does not harm the monsters.
  WEAPON_CANNOT_HARM: ['RULE', 'warn', 'item against', '', '{item} does not harm {against}.'],

  // 9.5 Setup-level notes and blockers
  // weapon: the weapon of the table, given where the table opens because a weapon of its own
  // list was found while another table fills more of its lists (amendment 8.2). "Fits your
  // synced bank best" would not be true of it.
  // higher: how many of the filled slots hold what is better than its pick here (WIKI_ABOVE, HELD_BETTER); the
  // count takes them for that pick. Of one filled slot "1 of them" would read badly.
  VARIANT_DEFAULT: ['RULE', 'info', 'filled listed', 'weapon higher', (params) =>
    `Shown first because ${params.weapon === undefined ? 'it fits your synced bank best' : '{weapon}, a weapon the wiki lists for this setup, was found in your synced bank'}` +
    `: {filled} of {listed} ${counted(params.listed, 'slot', 'slots')}` +
    ` ${counted(params.filled, 'is', 'are')} filled from the wiki's list` +
    (has(params.higher) ? `, ${params.filled === 1 ? '' : '{higher} of them '}with something better.` : '.')],
  // The table shown first because the bank is past the table for modest gear the order put first
  // (pastModest.js): its label, how many of its listed slots hold what the bank holds above the pick, of how
  // many; then the count of this table, as VARIANT_DEFAULT says it.
  VARIANT_PAST: ['RULE', 'info', 'past above of filled listed', 'higher', (params) =>
    "Shown first because your synced bank is past the {past} setup: the wiki's lists place what it holds above" +
    ` {above} of its {of} ${counted(params.of, 'pick', 'picks')}. {filled} of {listed} ${counted(params.listed, 'slot', 'slots')}` +
    ` ${counted(params.filled, 'is', 'are')} filled from the wiki's list here` +
    (has(params.higher) ? `, ${params.filled === 1 ? '' : '{higher} of them '}with something better.` : '.')],
  VARIANT_USER: ['ACCOUNT', 'info', '', '', 'You chose this setup last time.'],
  VARIANT_GENERIC: ['WIKI', 'info', 'task', '',
    "The wiki has no gear table for {task}. This is the wiki's general Slayer setup."],
  VARIANT_REQUIRES: ['RULE', 'warn', 'requirement status', '', by('status', {
    unmet: 'This setup needs {requirement}, which your account does not have.',
    unknown: 'This setup needs {requirement}. GearScape does not know whether your account has it.',
  })],
  // lacks 'ammo': one was found, and nothing it fires.
  LABEL_MISMATCH: ['WIKI', 'warn', 'label', 'lacks', (params) => `The wiki wrote this setup for {label}. ${params.lacks === 'ammo' ? 'None with its ammunition was found in your synced bank.' : NONE_FOUND}`],
  MULTI_STYLE: ['WIKI', 'info', '', '',
    'The wiki wrote this setup for switching between styles. Switch items are listed under each slot.'],
  ON_TASK: ['ACCOUNT', 'info', 'task', 'mode', byMode(
    (params) => `You are on ${articleOf(params.task)}{task} task, so task-only items are included.`,
    (params) => `You are on ${articleOf(params.task)}{task} task.`,
  )],
  ON_TASK_UNKNOWN: ['ACCOUNT', 'warn', '', 'mode',
    byMode('Your Slayer task is not known, so task-only items are left out.', 'Your Slayer task is not known.')],
  // A setup that is for a task, whatever the account is on (the rulings of the full trip, A1 and A2): of
  // a boss that is fought on no other time, and of a Slayer category. Where the account is known to be
  // on the category's task, ON_TASK says so instead. Without a name the data has nothing for the task.
  TASK_ONLY: ['WIKI', 'info', '', '', 'Only fought on a Slayer task, so this setup is for a task.'],
  TASK_FOR: ['RULE', 'info', '', 'task mode', byMode(
    (params) => `This setup is for ${namedTask(params)}, so task-only items are included.`,
    (params) => `This setup is for ${namedTask(params)}.`,
  )],
  WEAR_NOT_CHECKED: ['RULE', 'info', '', '',
    'Level and quest requirements for wearing these items are not checked unless a line says so.'],
  // `at` is shown as the time that has passed since. That is the bank's age only for a source
  // that dates its data by capture. For a file-dated source it is when the app last saw the
  // value change, and the sentence says so.
  BANK_AGE: ['ACCOUNT', 'info', 'source at', '', (params) => (FILE_DATED_SOURCES.includes(params.source)
    ? 'Bank data: {source}, last changed {at} ago.'
    : 'Bank data: {source}, {at} old.')],
  BANK_UNKNOWN: ['ACCOUNT', 'block', '', '', 'Your bank is not known. Open your bank once in RuneLite.'],
  // Blocks only for the strength "required"; see severityOf().
  MISSING_REQUIRED: ['RULE', 'block', 'against anyOf strength', 'unless all held immunity withShield', missingRequired],
  // The same row where nothing of it is missing, or where it is not known to apply.
  REQUIRED_NOTE: ['RULE', 'info', 'against anyOf strength conditional', 'all immunity withShield', requiredNote],
  DOES_NOT_STACK: ['RULE', 'info', 'a b', '', '{a} and {b} do not stack. Only one of the two bonuses applies.'],
  TASK_ATTRIBUTE: ['WIKI', 'info', 'attr', '', 'Every monster on this task is {attr}.'],
  // master: Krystilia, as the exporter names her; location (the stage 3b part 1 plan, D3): a place
  // that names the Wilderness, for a task whose master is not known. One of the two stands.
  WILDERNESS_TASK: ['ACCOUNT', 'warn', '', 'master location', wildernessTask],
  // Of a Slayer activity that is in the Wilderness whatever the task (onlyWilderness.js).
  WILDERNESS_ONLY: ['WIKI', 'warn', 'why', '', by('why', {
    master: 'No Slayer master but Krystilia assigns these monsters, and her tasks must be done in the Wilderness.',
    place: 'These monsters are found only in the Wilderness.',
  })],
  // A general table of a combat class the monsters of the task cannot be harmed with
  // (slayer-combat-classes.json). `except` names what the task page excepts.
  CLASS_CANNOT_HARM: ['WIKI', 'warn', 'cls', 'except', by('cls', Object.fromEntries(Object.entries(HARM_WORDS).map(([cls, words]) => [
    cls,
    (params) => `The monsters of this task cannot be harmed with ${words}${has(params.except) ? ', except with {except}' : ''}.`,
  ])))],
  SLAYER_UNKNOWN_TASK: ['RULE', 'warn', 'name', '',
    "GearScape has no data for the task \u201c{name}\u201d. This is the wiki's general Slayer setup."],
  CROSSCHECK_MISMATCH: ['RULE', 'warn', '', '',
    'The wiki page changed while it was being read. Tabs, notes and inventories are missing until the next refresh.'],
  PAGE_STALE: ['RULE', 'info', 'at', '', 'Wiki page last read {at}.'],
  // "From my bank" shows what the synced bank holds, and leaves the wiki's example loadouts and,
  // beside an inventory of the setup's own, the page's other inventories to the other position
  // of the switch (amendment 16.5). The setup panel says so where it left one out.
  SHOWN_IN_RECOMMENDED: ['RULE', 'info', 'what', '', by('what', {
    examples: 'The wiki\'s example loadouts are shown in “Recommended (wiki)”.',
    inventories: 'The other inventories on this wiki page are shown in “Recommended (wiki)”.',
    both: 'The wiki\'s example loadouts and the other inventories on this wiki page are shown in “Recommended (wiki)”.',
  })],
  // A set tab, and the table it is built on (the set alternative plan, 5.7, task 7; §9.12). A tab
  // wears a complete set the wiki lists for its table; no sentence says the set is worth more.
  SET_TAB: ['RULE', 'info', 'set base', '', 'This setup wears the full {set} set found in your synced bank. The wiki lists its pieces for the {base} setup.'],
  SET_NO_COMPARE: ['RULE', 'info', 'set', '',
    'GearScape does not calculate damage, so it cannot compare the bonus of the {set} set with the items the set replaces, and does not say which is better.'],
  // The effect line of the sets table, as the wiki states it, with the set's page as its source.
  // With `item`, the set's enhancer, what the wiki says of the set worn with it.
  SET_EFFECT: ['WIKI', 'info', 'set effect', 'item', (params) => (has(params.item) ? 'The wiki on the {set} set with the {item}: {effect}' : 'The wiki on the {set} set: {effect}')],
  SET_CHARGE_FIRST: ['ACCOUNT', 'warn', 'set items', '', 'The {set} set gives its bonus only once these are made ready for use: {items}.'],
  SET_TASK_HELM: ['RULE', 'warn', 'set helmet task', '', (params) =>
    `On ${articleOf(params.task)}{task} task the {set} set takes the head slot, so this setup leaves out the bonus of the {helmet} found in your synced bank.`],
  // `sets` and `tabs`: one set for each tab, in the order the tabs stand.
  SET_OFFERED: ['ACCOUNT', 'info', 'sets tabs', '', setOffered],
  VOID_NOT_LISTED: ['WIKI', 'info', 'activity', '',
    "The full Void Knight set was found in your synced bank, but none of the wiki's setups for {activity} lists it, so GearScape offers no Void setup here."],
  // "Void with switches" (the set alternative plan, 5.7, task 8; §9.12): the setup that wears the
  // Void set with the helm of one style and carries the wiki's own switching inventory. `styles`
  // are the classes it carries switches for (SWITCHES_TAB), or every class whose helm was found,
  // the one worn first (SWITCHES_OFFERED).
  SWITCHES_TAB: ['RULE', 'info', 'helm styles grid', '', refusing(noStyles('styles'),
    () => "This setup wears the Void Knight top, robe and gloves found in your synced bank with the {helm}, and carries the switches for {styles} of the wiki's inventory “{grid}” on this page.")],
  SWITCHES_OFFERED: ['ACCOUNT', 'info', 'tab styles grid', '', refusing(noStyles('styles'),
    () => "The full Void Knight set with the helms for {styles} was found in your synced bank. The setup “{tab}” under More setups wears it and carries the switches of the wiki's inventory “{grid}”.")],
  SWITCHES_OVERFLOW: ['RULE', 'warn', 'n m', 'k', switchesOverflow],
  SWITCH_MISSING: ['ACCOUNT', 'info', 'style variant', '', refusing(noStyles('style'),
    () => "No weapon for {style} was found in your synced bank among the wiki's {variant} setup of this page and the inventory it carries, so this setup carries none for {style}.")],

  // 9.6 Inventory reasons
  INV_WIKI: ['ACCOUNT', 'info', 'have need', '', '{need} needed, {have} found in your synced bank.'],
  INV_PARTIAL: ['ACCOUNT', 'warn', 'have need', '', '{need} needed, only {have} found in your synced bank.'],
  INV_DOSE: ['ACCOUNT', 'info', 'wikiItem found', '', 'The wiki lists {wikiItem}. Found in your synced bank as {found}.'],
  INV_SUB_CLASS: ['RULE', 'info', 'wikiItem chosen clsText', '',
    '{wikiItem} was not found in your synced bank. {chosen} is the best {clsText} found there.'],
  INV_PLACEHOLDER: ['WIKI', 'info', 'clsText chosen', '',
    'The wiki says {clsText}. {chosen} was found in your synced bank.'],
  INV_PLACEHOLDER_NONE: ['WIKI', 'warn', 'clsText', '', `The wiki says {clsText}. ${NONE_FOUND}`],
  INV_SWITCH: ['WIKI', 'info', '', '', 'Gear switch from the wiki setup.'],
  INV_SWITCH_MISSING: ['ACCOUNT', 'info', 'item', '',
    'Gear switch from the wiki setup. {item} was not found in your synced bank.'],
  // A gear switch of the wiki's inventory that the bank lacks, filled from the bank by the tables
  // of the page that name it (the set alternative plan, D1 to D8): why it stands in, by its kind,
  // and what it fires where that is not what the wiki's item fires.
  INV_SWITCH_ROLE: ['RULE', 'info', 'wikiItem chosen kind', 'slot cls variant', switchRole],
  // The bank takes over (takeover.js, inventory.js): a job done already, the gear of another style in
  // the slots of what the setup wears, the next food or potion of a class, and more healing in a slot
  // that has nothing of its own to hold.
  INV_COVERED: ['RULE', 'info', 'wikiItem by how', '', covered],
  INV_SWITCH_SWAP: ['RULE', 'info', 'worn chosen slot style variant', 'instead lists shared as like metric value than', switchSwap],
  // A gear switch the wiki packs and the bank holds, where the bank holds better for its job (betterSwitch.js).
  INV_SWITCH_BETTER: ['RULE', 'info', 'wikiItem chosen basis', 'slot cls use lists shared as like metric value than', switchBetter],
  INV_SUB_SHORT: ['RULE', 'info', 'wikiItem chosen clsText', 'have need', subShort],
  INV_SPARE: ['RULE', 'info', 'wikiItem chosen why', 'by have need', spare],
  INV_SWITCH_AMMO: ['RULE', 'warn', 'chosen wikiItem', 'fires wikiFires', switchAmmo],
  INV_SWITCH_NO_AMMO: ['RULE', 'warn', 'chosen fires', '', switchNoAmmo],
  // The ammunition of a weapon that stands in, where the wiki's inventory has none it fires.
  INV_SWITCH_FIRES: ['RULE', 'info', 'weapon chosen', '', '{weapon} stands in here and fires {chosen}, which was found in your synced bank.'],
  // An item carried for something other than its bonuses: a tool, a weapon that alone harms a monster.
  INV_SWITCH_JOB: ['RULE', 'info', 'wikiItem chosen', '', '{wikiItem} was not found in your synced bank. {chosen} does the same job.'],
  INV_VENOM_TO_POISON: ['WIKI', 'warn', 'chosen', '', 'One dose of {chosen} turns venom into poison, and a second dose cures that.'],
  // A switch GearScape adds to the wiki's inventory of "Void with switches" (the set alternative
  // plan, D25): the weapon of a carried class the inventory lacks, its ammunition and its shield.
  INV_SWITCH_STYLE: ['RULE', 'info', 'item part style variant', 'weapon', switchStyle],
  INV_REQUIRED: ['RULE', 'info', 'against', '', 'Needed for {against}.'],
  INV_AUTOFINISH: ['ACCOUNT', 'info', 'against', '', 'Your account has the auto-finish unlock for {against}.'],
  INV_RUNES: ['WIKI', 'info', 'runes', '', 'Runes the wiki puts in the rune pouch: {runes}.'],
  INV_MISSING: ['ACCOUNT', 'warn', 'item', 'price',
    plus('{item} was not found in your synced bank.', 'price', ' Grand Exchange price: about {price}.')],
  INV_NEEDS_SHIELD: ['WIKI', 'warn', 'chosen', '',
    '{chosen} gives full dragonfire protection only together with an anti-dragon shield or dragonfire shield.'],
  INV_UNRESOLVED: ['RULE', 'info', 'raw', '', 'The wiki lists \u201c{raw}\u201d. GearScape could not match it to an item.'],
  INV_GENERIC: ['RULE', 'info', '', '', "GearScape's default list. It is not from the wiki."],
  // The lines of that list. They say what the bank holds of a class and nothing of the wiki,
  // which names no class there. `clsText` is the noun of the class ("food", "prayer restore").
  INV_CLASS_FOUND: ['ACCOUNT', 'info', 'chosen clsText have', '',
    '{chosen} is the best {clsText} found in your synced bank ({have}).'],
  INV_CLASS_NONE: ['ACCOUNT', 'warn', 'clsText', '', 'No {clsText} was found in your synced bank.'],
  // The folded line under an inventory of "From my bank", which draws only what was found: how
  // many of the items the wiki packs were not (amendment 10.6). It opens the list of them. bring: the
  // wiki has no inventory, and says what to bring (skilling/pack.js).
  INV_NOT_FOUND: ['ACCOUNT', 'info', 'n', 'bring', (params) =>
    `{n} ${counted(params.n, 'item', 'items')} ${params.bring === true ? 'the wiki says to bring' : "from the wiki's inventory"} ${counted(params.n, 'was', 'were')} not found in your synced bank.`],
  // The full trip (trip.js): what GearScape packs in the slots the wiki leaves free, the slots of what the
  // bank cannot give, and those a stand-in or a method the bank lacks gives up. Above the grid: what was
  // added, that the bank ran out, a method the bank lacks, a limit that stopped the fill, a setup the wiki
  // packs nothing for, and runes nobody names. On a slot: why it was free, and what it holds.
  // replaced: some of the slots held an item of the wiki's that the bank cannot give, and were not free.
  TRIP_FILLED: ['ACCOUNT', 'info', 'n items', 'replaced', (params) => `{n} ${params.replaced === true ? '' : 'free '}${counted(params.n, 'slot', 'slots')} filled from your bank: {items}.`],
  // food: the bank has prayer restores left, beyond the share, and nothing to heal with. none: the setup
  // holds none of it from the bank at all.
  TRIP_EMPTY: ['ACCOUNT', 'info', 'n', 'food none', (params) => `Your synced bank has no ${params.none === true ? '' : 'more '}${params.food === true ? 'food' : 'food or prayer restores'}, so {n} ${counted(params.n, 'slot stays', 'slots stay')} free.`],
  TRIP_METHOD: ['ACCOUNT', 'warn', 'item', '', 'This method needs {item}, which was not found in your synced bank.'],
  TRIP_LIMIT: ['RULE', 'info', 'item limit', '', '{item} costs more than {limit} to lose, so it stays in the bank.'],
  TRIP_NO_WIKI: ['RULE', 'info', '', 'borrowed', plus('The wiki gives no inventory for this setup.', 'borrowed', ' This one is from the same page.')],
  TRIP_RUNES: ['RULE', 'info', '', 'pouch', (params) => (params.pouch === true ? 'Fill the rune pouch with the runes for your spell.' : 'Bring the runes for your spell.')],
  TRIP_SLOT: ['RULE', 'info', 'what', 'why item against by how', tripSlot],

  // 9.7 Readiness reasons (boss list)
  REQ_MET: ['ACCOUNT', 'info', 'text', '', 'Met: {text}.'],
  REQ_MISSING: ['ACCOUNT', 'block', 'text', 'have', plus('Missing: {text}.', 'have', ' You have {have}.')],
  // An item or an amount of coins that was looked for in every synced container and not found.
  REQ_NOT_FOUND: ['ACCOUNT', 'block', 'text', '', '{text}: not found in your synced bank.'],
  REQ_UNKNOWN: ['ACCOUNT', 'warn', 'text', '', 'Not known: {text}.'],
  STAT_OK: ['ACCOUNT', 'info', 'n', '', (params) => (params.n === 1
    ? "The {n} level the wiki's ladder recommends is met."
    : "All {n} levels the wiki's ladder recommends are met.")],
  STAT_SHORT: ['ACCOUNT', 'warn', 'skill have recommended', '',
    "{skill} {have}; the wiki's ladder recommends {recommended}."],
  // higher: as of VARIANT_DEFAULT. The weapon is never one of them.
  GEAR_OK: ['ACCOUNT', 'info', 'filled listed weapon row', 'higher', (params) =>
    `{filled} of {listed} ${counted(params.listed, 'slot', 'slots')} filled from the wiki's list,` +
    ` including the weapon ({weapon}, wiki choice {row})${has(params.higher) ? ', and {higher} of them with something better.' : '.'}`],
  GEAR_GAP: ['ACCOUNT', 'warn', 'variant', '', "None of the wiki's weapons for {variant} was found in your synced bank."],
  SUPPLY_MISSING: ['ACCOUNT', 'warn', 'clsText', '', `The wiki's inventory has {clsText}. ${NONE_FOUND}`],
  EXPERIENCE: ['ACCOUNT', 'info', 'kc', 'pb', plus('Kill count {kc}.', 'pb', ' Best time {pb}.')],
  EXPERIENCE_NONE: ['ACCOUNT', 'info', '', '', 'No kills recorded.'],
  CA_PROGRESS: ['ACCOUNT', 'info', 'done total', '', 'Combat Achievements here: {done} of {total}.'],
  // `page` names the guide the rate is from; the sentence does not show it.
  GP_GUIDE: ['WIKI', 'info', 'gp page', '', "Wiki guide rate: {gp} gp per hour with the guide's own setup."],

  // 9.8 Slayer and skilling lines
  // amount: how many are to be killed. A source that does not say is not read as 0.
  SLAYER_TASK_CHANGED: ['ACCOUNT', 'info', 'task', 'amount', (params) =>
    (has(params.amount) ? 'New Slayer task: {amount} {task}.' : 'New Slayer task: {task}.')],
  SLAYER_TASK_DONE: ['ACCOUNT', 'info', 'task', '', 'Slayer task finished: {task}.'],
  SLAYER_LAG: ['RULE', 'info', '', '',
    'Without the Account Data Exporter plugin a new task can show up to five minutes late.'],
  KIT_TOOL_NEXT: ['WIKI', 'info', 'tool level have', '', 'Next: {tool} at level {level}. You have {have}.'],
  KIT_ITEM: ['ACCOUNT', 'info', 'item found', '', by('found', [
    [true, '{item}: found in your synced bank.'],
    [false, '{item}: not found in your synced bank.'],
  ])],
  // A skilling setup (the stage 3b part 2 plan, section 7). Why an item is worn where the wiki's own
  // list leaves the slot open, and what a tool that cannot be wielded is carried for.
  SKILL_TOOL: ['RULE', 'info', 'kind skill', 'level best unknown', skillTool],
  SKILL_OUTFIT: ['WIKI', 'info', 'set skill found total', '', (params) =>
    `Part of the {set}, which the wiki lists for {skill}. {found} of {total} ${counted(params.total, 'piece', 'pieces')} found in your synced bank.`],
  SKILL_ITEM: ['WIKI', 'info', 'skill says', '', 'The wiki lists it for {skill}: {says}'],
  // here: at a place or a boss, as noHelpHere of KEEP_EMPTY.
  SKILL_WEIGHT: ['RULE', 'info', 'skill', 'here', (params) =>
    `Nothing found ${params.here === true ? 'for this slot in your synced bank helps here' : 'in your synced bank helps {skill} in this slot'}. Worn to save run energy.`],
  // A warm item at the Wintertodt. set: the outfit the page prefers, for a piece of it. other: what the list
  // gave the slot.
  SKILL_WARM: ['WIKI', 'info', 'count', 'set other', (params) =>
    `The wiki says to wear {count} warm items here${params.set === undefined ? '' : ', and prefers the {set}'}.${params.other === undefined ? '' : ' This one takes the place of the {other}.'}`],
  // A tool that is held as the form for the other hand (skilling.json, `swaps`).
  SKILL_SWAP: ['WIKI', 'info', 'item held', '', 'Use "Swap" on your {held} to turn it into the {item}.'],
  SKILL_ENERGY: ['RULE', 'info', '', '', 'Carried to restore run energy.'],
  // steps: the steps of GearScape's order the skill has, where it has more than one.
  SKILL_TABLE: ['RULE', 'info', 'skill', 'steps', plus('The wiki lists these items for {skill} but does not rank them.', 'steps', " GearScape's order: {steps}.")],
  // What the next level of a skill completes, on its page; GOAL_SKILL says the whole list of it.
  SKILL_GOAL: ['ACCOUNT', 'info', 'skill level goal', 'more', refusing(moreRefused, (params) =>
    `{skill} {level} is the last level missing for {goal}${has(params.more) ? ` and {more} more ${counted(params.more, 'step', 'steps')}` : ''}.`)],
  // A general setup of which the bank shows nothing.
  SKILL_NOT_FOUND: ['ACCOUNT', 'info', 'skill', '', 'Nothing you can use for {skill} was found in your synced bank.'],
  SKILL_NONE: ['WIKI', 'info', 'skill', '', "The wiki's list of skilling equipment has nothing for {skill}."],
  // A place whose page has a gear table and no inventory, and one whose page has lost its table.
  // Other goods of the skill in the place of those the wiki packs (skilling.json, the goods of a place).
  SKILL_GOODS: ['WIKI', 'info', 'wikiItem chosen noun', 'left have need', skillGoods],
  SKILL_PACK: ['RULE', 'info', 'place', '', 'The wiki has no inventory for {place}. GearScape packs what the wiki says to bring.'],
  SKILL_NO_TABLE: ['WIKI', 'info', 'place skill', '', 'The wiki page has no gear table for {place} now. Use the general {skill} setup instead.'],
  SKILL_HOUSE: ['RULE', 'info', '', '', 'An outfit in the costume room of your player-owned house is not part of the sync.'],
  // Without a level the tool is no weapon at all (a Harpoon). worn: what the weapon slot holds in its place.
  // shield: what is worn in the other hand, for a tool that takes both.
  TOOL_CARRY: ['RULE', 'info', '', 'skill level have worn shield', refusing(
    (params) => ['skill', 'level', 'have'].find((name) => has(params[name]) !== has(params.level)) ?? null,
    (params) => (has(params.worn)
      ? 'Carried: the {worn} takes the weapon slot. The wiki says it also works from the inventory.'
      : has(params.level)
        ? 'Carried: wielding it needs {level} {skill} and you have {have}. The wiki says it also works from the inventory.'
        : has(params.shield) ? 'Carried: it takes both hands, and the {shield} is worn. The wiki says it also works from the inventory.'
        : 'Carried: it cannot be wielded, and works from the inventory.'))],
  TOOL_BETTER: ['WIKI', 'info', 'tool level', 'price',
    plus('Usable at your level and not found in your synced bank: {tool} (level {level}).', 'price', ' About {price}.')],
  INV_FREE: ['RULE', 'info', 'n product', '', (params) => `{n} ${counted(params.n, 'slot is', 'slots are')} left free for {product}.`],

  // 9.9 Getting there (where a boss or a Slayer task is, and the ways there)
  // before: how many ways the wiki lists before the suggested one, which are not known to be open.
  // unread (review of 2026-10-15 after Q1, finding 3): the way's own words, drawn below it, hold a
  // requirement GearScape does not read, so the account can use it only as far as GearScape checks it.
  ROUTE_SUGGESTED: ['RULE', 'info', 'before', 'unread', refusing(
    (params) => (Number.isInteger(params.before) && params.before >= 0 ? null : 'before'),
    (params) => {
      const checked = params.unread === true ? ' as far as GearScape checks it' : '';
      const words = params.unread === true ? " The wiki's words below name a requirement GearScape does not check." : '';
      if (params.before === 0) return `The wiki lists this way first, and your account can use it${checked}.${words}`;
      const before = params.before === 1
        ? 'The way listed before it is not known to be open to your account.'
        : 'The {before} ways listed before it are not known to be open to your account.';
      return `The first way on the wiki's list that your account can use${checked}. ${before}${words}`;
    },
  )],
  ROUTE_NONE_OPEN: ['ACCOUNT', 'warn', '', '', 'No way the wiki lists is known to be open to your account.'],
  // In place of ROUTE_NONE_OPEN where every way of the route is not checked: the gap is
  // GearScape's own (a method it has not checked against the wiki), not the account's.
  ROUTE_NONE_CHECKED: ['RULE', 'info', '', '', 'GearScape has not yet checked what the ways the wiki lists here need, so it suggests none.'],
  // The label of the fold that holds the ways the account cannot use yet.
  ROUTE_LOCKED: ['ACCOUNT', 'info', 'n', '', (params) => (params.n === 1 ? '1 more way needs an unlock.' : '{n} more ways need unlocks.')],
  ROUTE_NOT_CHECKED: ['RULE', 'info', '', '', 'GearScape does not know what this way uses, so it is not checked.'],
  ROUTE_NOT_VALIDATED: ['RULE', 'info', 'method', '', 'GearScape has not checked what {method} needs against the wiki.'],
  // A row with destinations whose way names none of them, and no place after the method either
  // (review of 2026-10-15 after Q1, finding 4: the wiki may name one in words GearScape does not
  // read, so the sentence says what GearScape cannot tell, not what the wiki does not say).
  ROUTE_NO_DESTINATION: ['RULE', 'info', 'method', '', 'GearScape cannot tell which destination of {method} this way uses, so it is not checked.'],
  // place: the words a way names right after the method ("to Soul Wars"), no destination of its row.
  ROUTE_UNKNOWN_DESTINATION: ['RULE', 'info', 'method place', '', 'GearScape does not know {place} as a destination of {method}, so this way is not checked.'],
  // link: the link as the wiki writes it, which names the row only in another case of a later letter.
  ROUTE_OTHER_SPELLING: ['RULE', 'info', 'method link', '', 'The wiki links {link} here; GearScape has not checked that it is the page of {method}, so this way is not checked.'],
  ROUTE_ONLY_CONNECTORS: ['RULE', 'info', 'methods', '',
    'This way names only {methods}, which need nothing; GearScape cannot tell what the rest of the way needs, so it is not checked.'],
  ROUTE_CONDITION_NOT_READ: ['RULE', 'info', '', '', 'GearScape cannot read the condition this way begins with, so it is not checked.'],
  ROUTE_RUNES: ['RULE', 'info', '', '', 'Runes are not checked.'],
  ROUTE_MARKED: ['ACCOUNT', 'info', 'text', '', '{text}: you said you have this.'],
  // A way, the section's opening words or one of its closing notes, as the wiki writes them.
  ROUTE_WIKI: ['WIKI', 'info', 'text', '', '{text}'],
  ROUTE_NO_SECTION: ['WIKI', 'info', 'page', '', 'The wiki page {page} has no section about getting there.'],
  ROUTE_PAGE_NOT_HELD: ['RULE', 'info', 'page', '', 'GearScape does not hold the text of the wiki page {page}.'],
  ROUTE_NO_PAGE: ['RULE', 'info', 'place', '', 'GearScape reads no wiki page about getting to {place}.'],
  // A section about getting there of which GearScape reads no way (a table, say).
  ROUTE_NOT_READ: ['RULE', 'info', 'page', '', 'GearScape cannot read the ways on the wiki page {page}.'],
  // methods: the first open method of each step that is no connector, joined with ", then ".
  ROUTE_HINT: ['ACCOUNT', 'info', 'methods place', '', 'Suggested way to {place}: {methods}.'],
  PLACE_ASSIGNED: ['ACCOUNT', 'info', 'area', 'master', (params) => (has(params.master)
    ? '{master} assigned this task to {area}. Kills elsewhere do not count.'
    : 'This task was assigned to {area}. Kills elsewhere do not count.')],
  // The label of the fold that holds a Konar task's other places.
  PLACE_ELSEWHERE: ['ACCOUNT', 'info', 'n area', '', (params) => (params.n === 1
    ? '1 more place the wiki lists for this task. Only kills in {area} count.'
    : '{n} more places the wiki lists for this task. Only kills in {area} count.')],
  // The label of the fold that holds the places the account cannot enter yet.
  PLACE_LOCKED: ['ACCOUNT', 'info', 'n', '', (params) => (params.n === 1 ? '1 more place needs an unlock.' : '{n} more places need unlocks.')],
  // An access-like line of a place's notes that GearScape does not read, as the wiki writes it.
  PLACE_NOTE: ['WIKI', 'info', 'text', '', '{text}'],
  PLACE_TASK_WIDE: ['WIKI', 'info', 'monster', '', 'The wiki lists these places for the whole task, not for {monster} alone.'],
  // A task without a location table: its places come from its monsters' pages, and the picked
  // monster's own page names none.
  PLACE_FROM_OTHER_MONSTERS: ['WIKI', 'info', 'monster', '', "The wiki names no place for {monster}. These are the places of the task's other monsters."],
  // The label of the fold that holds a Wilderness task's places that do not name the Wilderness.
  PLACE_OUTSIDE_WILDERNESS: ['ACCOUNT', 'info', 'n', '', (params) => (params.n === 1
    ? '1 more place the wiki lists for this task does not name the Wilderness. Only kills in the Wilderness count for this task.'
    : '{n} more places the wiki lists for this task do not name the Wilderness. Only kills in the Wilderness count for this task.')],
  PLACE_NONE: ['WIKI', 'info', 'subject', '', 'The wiki pages GearScape reads name no place for {subject}.'],

  // 9.10 Wilderness risk: the sentences of the Wilderness spec's section 6, as the Wilderness
  // plan's 5.4 gives them (the forms of its review among them). A limit and a game value are
  // written in full, a price or a loss through formatGp ("about 7.4K gp").
  // 6.1 Setup-level notes. maxLevel: none for a boss fought "and deeper".
  // place: a skilling place, where nothing is fought.
  WILDERNESS_BOSS: ['WIKI', 'warn', 'zone minLevel', 'maxLevel place', wildernessBoss],
  RISK_MODE: ['RULE', 'info', 'kept limit', 'required', riskMode],
  RISK_MODE_OFF: ['RULE', 'info', '', '', 'Wilderness risk mode is off, so this setup is picked as GearScape picks it anywhere else.'],
  RISK_KEPT_RULE: ['WIKI', 'info', 'setting', '', by('setting', [
    [3, 'The wiki says a player who is not skulled keeps the 3 most valuable items they carry when they die.'],
    [4, 'The wiki says a player who is not skulled keeps the 3 most valuable items they carry when they die, and 1 more while the Protect Item prayer is active.'],
    [1, 'The wiki says a skulled player keeps only the most valuable item they carry, and only while the Protect Item prayer is active.'],
    [0, 'The wiki says a skulled player keeps nothing when they die without the Protect Item prayer.'],
  ])],
  RISK_TOTAL: ['ESTIMATE', 'warn', 'gp kept', '', riskTotal],
  RISK_EXCLUDES: ['RULE', 'info', '', '',
    'Not in that figure: ammunition, runes, charges stored in items, food and potions, and whatever else is in your inventory.'],
  RISK_NOT_COUNTED: ['RULE', 'info', 'items', '', 'Also not in that figure, because GearScape has no price and no wiki rule for them: {items}.'],
  // figure false: without prices, where no figure stands (review, finding 10).
  RISK_GONE_WORN: ['WIKI', 'warn', 'items', 'figure', goneWorn],
  RISK_CHECK_GAME: ['WIKI', 'warn', '', '',
    'The game ranks items by its own Grand Exchange guide prices and by its own values for items that cannot be traded. Before you go, open “Items Kept on Death” in the Worn Equipment tab and see what it keeps.'],
  RISK_SKULL: ['WIKI', 'warn', '', '',
    "This holds only while you are not skulled. The wiki recommends turning on “PK Skull Prevention” in the game's settings."],
  RISK_PROTECT_ITEM: ['WIKI', 'warn', '', '',
    'One of these items is kept only while the Protect Item prayer is active when you die. The wiki says the prayer cannot be used on High Risk worlds.'],
  // approach (review, finding 12): G13 and G16 of the King Black Dragon's strategy page.
  // place: a skilling place, where nothing is fought; the way to one has no instance.
  RISK_PVM_DEATH: ['WIKI', 'info', 'zone', 'place', by('zone', {
    in: (params) => `${params.place === true ? 'If anything but a player kills you there' : 'If the boss kills you'}: the wiki says a death counts as a kill by a player only when a player fought you in the 30 seconds before. Otherwise what you do not keep goes to a gravestone where you died, and food and potions are deleted.`,
    approach: (params) => (params.place === true ? null : 'If the boss kills you in an instance: the wiki says the instance collapses and what you do not keep goes to a gravestone outside the lever, which stands in the Wilderness. The wiki also warns that a player killer can use a bug to take the items in your gravestone.'),
  })],
  // A Krystilia task of revenants (review of the built work, finding 4): the evidence D8 of the
  // Wilderness spec, Revenant Caves (rev 15274504), saved line 26. In the place of RISK_PVM_DEATH.
  RISK_REVENANT_DEATH: ['WIKI', 'info', '', '',
    'If a revenant kills you in the Revenant Caves: the wiki says that death counts as a kill by another player even when no player fought you, so what you do not keep is lost as it would be to a player.'],
  // One note per cause that has items (review, finding 11).
  RISK_SPECIAL_LEFT: ['RULE', 'info', 'items cause', 'limit', specialLeft],
  RISK_WEAPON_UNKEPT: ['RULE', 'warn', 'item gp', 'role limit cheaper cheaperGp', weaponUnkept],
  // withheld: the character has no prices, whatever is downloaded (the plan of the right market, B7).
  RISK_NO_PRICES: ['RULE', 'warn', '', 'withheld', (params) =>
    `${params.withheld === true ? 'There are no prices for this character' : 'Prices are not downloaded'}, so this setup could not be picked for risk. It is the setup GearScape picks anywhere else.`],
  // 6.2 Per-slot details
  RISK_KEPT: ['ESTIMATE', 'info', 'kept', 'gain metric over', riskKept],
  // also: some item of the setup is meant to be kept; without it (the switch off, or nothing over
  // the limit) "also" would point at items no line marks (review, finding 13).
  RISK_KEPT_FREE: ['ESTIMATE', 'info', 'kept', 'also', refusing(keptRefused(KEPT_SOME),
    (params) => `At GearScape's prices this is${params.also === true ? ' also' : ''} ${params.kept === 1 ? 'the most valuable item' : 'one of the {kept} most valuable items'} of this setup.`)],
  // plus (review, D27): what is lost with it besides, the Magic shortbow scroll.
  RISK_ASSUMED_VALUE: ['RULE', 'warn', 'item as gp', 'plus', (params) =>
    `GearScape takes the game to rank {item} by the price of {as}${has(params.plus) ? ' and {plus}' : ''}, about {gp} gp. The wiki does not say so in plain words. Check it in the game.`],
  // The form price is RISK_LOSS_PRICE (review, finding 10): a loss at GearScape's prices is no wiki fact.
  RISK_LOSS: ['WIKI', 'info', 'basis', 'gp to plus', by('basis', {
    repair: 'If it is not kept: the wiki says it breaks and costs {gp} gp to repair.',
    mangled: 'If it is not kept: the wiki says a locked item is mangled above level 20 Wilderness and costs {gp} gp to repair.',
    converted: (params) => (has(params.plus)
      ? 'If it is not kept: the wiki says the killer gets {to} for it and the {plus} cannot be got back, about {gp} gp in all.'
      : 'If it is not kept: the wiki says the killer gets {to} for it, about {gp} gp.'),
    rebuy: 'If it is not kept: the wiki says it turns into coins for the killer. A new one costs {gp} gp.',
    perdu: "If you lose it: the wiki lists it in Perdu's Lost Property shop for {gp} gp.",
    kept: 'The wiki says this item is always kept when a player kills you in the Wilderness.',
    gone: 'If it is not kept: the wiki says it is lost for good above level 20 Wilderness, unless it is locked with a Trouver parchment.',
  })],
  RISK_LOSS_PRICE: ['ESTIMATE', 'info', 'gp', '', 'If it is not kept: about {gp} gp.'],
  // Without a value: a row of Recommended mode (a worn item never lacks one). mode 'recommended':
  // a row of Recommended, which has no figure to leave it out of (review, finding 13). traded: it
  // can be traded and has no price (unknownItem()).
  RISK_LOSS_UNKNOWN: ['RULE', 'info', '', 'value mode traded', lossUnknown],
  // items and prices are two lists of one length; show() writes each item with its price.
  RISK_BUY: ['ESTIMATE', 'info', 'items prices limit', '', "The wiki's choices for this slot that cost {limit} gp or less: {items}."],
  // Review of the built work, finding 3: the choices that cannot be traded and that the death
  // table prices at the limit or less, from Perdu's Lost Property shop or as a new one, which only
  // an account that unlocked them can get. The prices are the wiki's, written as they are.
  RISK_BUY_UNLOCKED: ['WIKI', 'info', 'items prices limit', '',
    "The wiki's choices for this slot that cost {limit} gp or less to get again where you have unlocked them, from Perdu's Lost Property shop or as a new one: {items}."],
  // Review of the built work, finding 3: a slot a row of required items locks, worn over the limit
  // and not kept: the row's entries for the slot that can be bought for the limit or less.
  RISK_REQUIRED_BUY: ['ESTIMATE', 'info', 'items prices limit', '', 'Of what this setup needs in this slot, these cost {limit} gp or less: {items}.'],
  // 6.3 Skip reasons
  SKIP_RISK_LIMIT: ['RULE', 'info', 'item gp limit basis', '', by('basis', {
    price: '{item}: about {gp} gp, more than your limit of {limit} gp for an item that is not kept.',
    repair: '{item}: {gp} gp to repair when it is not kept, more than your limit of {limit} gp.',
    mangled: '{item}: {gp} gp to repair when it is not kept, more than your limit of {limit} gp.',
    converted: '{item}: about {gp} gp to replace when it is not kept, more than your limit of {limit} gp.',
    rebuy: '{item}: about {gp} gp to replace when it is not kept, more than your limit of {limit} gp.',
    perdu: '{item}: about {gp} gp to replace when it is not kept, more than your limit of {limit} gp.',
  })],
  SKIP_RISK_GONE: ['WIKI', 'info', 'item', '',
    '{item}: the wiki says it is lost for good when a player kills you above level 20 Wilderness and it is not among the items kept, unless it is locked with a Trouver parchment. GearScape does not count on it being kept.'],
  // traded: it can be traded and has no price (unknownItem()).
  SKIP_RISK_UNKNOWN: ['RULE', 'info', 'item', 'value traded', (params) => {
    if (params.traded === true) {
      return has(params.value)
        ? '{item}: GearScape has no price for it and no wiki rule for what a player kill does to it, and the game values it at {value} gp, more than your limit.'
        : '{item}: GearScape has no price, no wiki rule and no value for it.';
    }
    return has(params.value)
      ? '{item}: it cannot be traded, GearScape has no wiki rule for what a player kill does to it, and the game values it at {value} gp, more than your limit.'
      : '{item}: it cannot be traded, and GearScape has neither a wiki rule nor a value for it.';
  }],
  SKIP_RISK_ORDER: ['RULE', 'info', 'item keeper', '',
    '{item}: it is worth nearly as much as {keeper}, which is meant to be kept. The game might keep it instead.'],
  SKIP_RISK_SET: ['RULE', 'info', 'item set', '', '{item}: part of the {set} set. GearScape wears no set in a Wilderness setup.'],
  // Review of the built work, finding 11: a fill under the limit that lowers one of the first two
  // bonuses the setup is compared by. Magic damage is a percentage.
  SKIP_RISK_LOWERS: ['RULE', 'info', 'item metric value', '', (params) =>
    `{item}: it lowers your {metric} ({value}${params.metric === 'magic damage' ? '%' : ''}). GearScape fills no slot of a Wilderness setup under your limit with an item that lowers what the setup is worn for.`],
  // The stage 3b part 1 plan, 5.1 (D2): ammunition a weapon fires, passed over for the price of a
  // stack; gp, that price; without it GearScape has none.
  SKIP_RISK_AMMO: ['RULE', 'info', 'item stack limit', 'gp', (params) => (has(params.gp)
    ? '{item}: {stack} of them cost about {gp} gp, more than your limit of {limit} gp.'
    : '{item}: GearScape has no price for it, so it cannot tell whether {stack} of them cost {limit} gp or less.')],
  // 6.5 Warnings on a picked item
  RISK_ETHER: ['WIKI', 'warn', 'weapon', '',
    'The wiki says the revenant ether in {weapon} is always lost when you die in the Wilderness, also when the weapon is kept.'],
  // stack, stackGp: the price of a stack; cheaper (with prices and limit): the listed ammunition of
  // the kind the weapon fires of which such a stack costs the limit or less (review of the built
  // work, finding 6). over (with stack and limit; the stage 3b part 1 plan, D2): no listed copy
  // found costs the limit or less for a stack, and the pick is the one that costs least. fill (with
  // over; the review of stage 3b part 1, finding 1): the pick is no ammunition of the wiki's list,
  // none of which was found, and no ammunition found that the weapon fires costs the limit or less.
  RISK_AMMO: ['RULE', 'info', 'item gp', 'stack stackGp cheaper prices limit over fill', refusing(
    (params) => {
      if (has(params.stack) !== has(params.stackGp)) return has(params.stack) ? 'stack' : 'stackGp';
      if (has(params.over) && (params.over !== true || !(has(params.stack) && has(params.limit)))) return 'over';
      if (has(params.fill) && (params.fill !== true || params.over !== true)) return 'fill';
      return has(params.cheaper) && !(has(params.stack) && has(params.limit)) ? 'cheaper' : null;
    },
    (params) => {
      const stack = has(params.stack) ? ': {stack} of them cost about {stackGp} gp' : '';
      const base = `Not in the figure: {item} costs about {gp} gp each, and what you carry of it is at risk${stack}.`;
      const cheaper = has(params.cheaper) ? " The wiki's choices for this slot of which {stack} cost {limit} gp or less: {cheaper}." : '';
      const over = params.over !== true ? ''
        : params.fill === true ? " None of the wiki's ammunition for this setup was found in your synced bank, and no ammunition found that the weapon fires costs {limit} gp or less for {stack}, so GearScape picks the one that costs least."
          : " No ammunition of the wiki's list for this setup that was found in your synced bank costs {limit} gp or less for {stack}, so GearScape picks the one that costs least.";
      return `${base}${cheaper}${over}`;
    },
  )],
  // The stage 3b part 1 plan, 5.1 (D2): what the weapon fires has no price.
  RISK_AMMO_NO_PRICE: ['RULE', 'info', 'item stack limit', '',
    'Not in the figure: GearScape has no price for {item}, so it could not hold this ammunition to your limit of {limit} gp for {stack}.'],
  // Review of the built work, finding 7: an item of the death table's alwaysLost that is no weapon
  // (the Bracelet of ethereum, its page's line 41, the spec's evidence I22).
  RISK_ALWAYS_LOST: ['WIKI', 'warn', 'item', '',
    'The wiki says {item} is always lost when you die, so the game never keeps it, also where it would be one of your most valuable items.'],
  // 6.6 Inventory. gp is a known loss only, never a keep value.
  RISK_INV_ITEM: ['RULE', 'warn', 'item limit', 'gp value gone traded', invItem],
  RISK_INV_LOOTING_BAG: ['WIKI', 'warn', '', '',
    'The wiki says a looting bag is always lost when a player kills you, and the killer gets what is in it.'],
  RISK_INV_RUNE_POUCH: ['WIKI', 'warn', '', '',
    'The wiki says a rune pouch is lost when a player kills you unless it is locked with a Trouver parchment, and the runes in it are lost either way.'],
  RISK_INV_TOTAL: ['ESTIMATE', 'info', 'gp', '',
    'As far as its items were found in your synced bank and have a price, this inventory is worth about {gp} gp. That is not part of the figure above.'],
  // 6.7 The help texts of the Settings section. kept states no wiki rule (review, finding 10):
  // RISK_KEPT_RULE of the chosen setting follows it and says the rule.
  RISK_SETTING_HELP: ['RULE', 'info', 'setting', '', by('setting', {
    // The stage 3b part 1 plan, D3: a task whose location names the Wilderness.
    kept: 'Used for Wilderness bosses, and for Slayer tasks from Krystilia or for a place in the Wilderness.',
    // Review, finding 9: the weapon and an item a task requires with nothing cheaper of its row
    // are worn over the limit, and with the switch off the setup is the one of anywhere else. The
    // stage 3b part 1 plan, D1 and D2: the weapon only while something is kept, and ammunition by
    // the price of 100.
    limit: 'While Wilderness risk mode is on, a Wilderness setup wears nothing that costs more than this to lose and brings no ammunition of which 100 cost more, unless it is one of the items kept, the weapon while at least one item is kept, or something this setup needs that has nothing found under this limit to stand in for it. Lower it to risk less. GearScape then also leaves out what the wiki says is lost for good.',
  })],

  // 9.11 Progress: the sentences of goals and requirements (the stage 3b part 1 plan, 5.8). The
  // lists of GOAL_MISSING, GOAL_UNKNOWN, GOAL_SOFT and GOAL_SKILL hold describeReq() of leaves or
  // the titles of goals, at most three, and the count of the rest in `more`.
  GOAL_MET: ['ACCOUNT', 'info', '', '', 'Every requirement is met.'],
  GOAL_MISSING: ['ACCOUNT', 'block', 'items', 'more', withMore('Missing: ', '.')],
  GOAL_UNKNOWN: ['ACCOUNT', 'info', 'items', 'more', withMore('Not known from your sync: ', '.')],
  // items: the titles of the steps, at most three; n: how many there are.
  GOAL_LEADS_TO: ['RULE', 'info', 'n items', '', (params) => (params.n === 1
    ? 'Needed for 1 other step: {items}.'
    : 'Needed for {n} other steps, among them {items}.')],
  GOAL_REWARDS: ['WIKI', 'info', 'items', '', 'The wiki lists as rewards: {items}.'],
  GOAL_ORDER: ['ESTIMATE', 'info', '', '',
    "Ordered by GearScape's estimate of how much each step leads to, how close your account is to it and how long it takes; the first ten hold at most three steps of one kind. A step whose requirements are not all met, or that the sync cannot say whether you have done, never stands under Do now."],
  GOAL_STATE_UNKNOWN: ['ACCOUNT', 'info', 'kind', '', by('kind', STATE_UNKNOWN)],
  // form terms: the parts of the score, in the order of WHY_TERMS; capped: the cap of three moved
  // it past the first ten; seat: it was kept among them for its kind (`seat` 'diary' or 'ca').
  GOAL_WHY: ['ESTIMATE', 'info', 'form', 'terms n gp length need seat', goalWhy],
  GOAL_SOFT: ['RULE', 'info', 'items', 'more', withMore('GearScape counts these as advice, not as requirements: ', '.')],
  GOAL_SLAYER: ['ACCOUNT', 'info', 'name', 'amount', (params) =>
    `You are on ${articleOf(params.name)}{name} task${has(params.amount) ? ', {amount} left' : ''}. It stands first while it lasts.`],
  // items: the steps the level completes; confirm: what only the user can confirm of them.
  GOAL_SKILL: ['ACCOUNT', 'info', 'skill level items', 'more confirm', refusing(moreRefused, (params) =>
    `With {skill} {level}, nothing would be missing any more for {items}${has(params.more) ? ', and {more} more' : ''}${has(params.confirm) ? ', apart from what only you can confirm: {confirm}' : ''}.`)],
  GOAL_XP: ['ACCOUNT', 'info', 'xp skill level', '', '{xp} {skill} experience to go to level {level}.'],
  GOAL_CA_POINTS: ['ACCOUNT', 'info', 'points need tier', '', 'You have {points} Combat Achievement points, {need} short of the {tier} tier.'],
  GOAL_NONE: ['ACCOUNT', 'info', '', '', 'There is nothing to suggest right now: every step GearScape follows is done, or its requirements are not known.'],
  REQ_MARKED: ['ACCOUNT', 'info', 'text', '', '{text}: you marked this as done.'],
  REQ_BOOSTABLE: ['WIKI', 'info', 'skill boostable', '', by('boostable', [
    [true, 'The wiki says {skill} may be boosted for this.'],
    [false, 'The wiki says {skill} cannot be boosted for this.'],
  ])],
  REQ_TO_START: ['WIKI', 'info', '', '', 'The wiki says this is needed to start the quest.'],
  // The heading of the alternatives of a choice that is not met (the review of stage 3b part 1,
  // finding 2): one of the lines below it is enough.
  REQ_CHOICE_MISSING: ['ACCOUNT', 'block', '', '', 'One of the requirements below is enough, and none of them is met.'],
  REQ_CHOICE_UNKNOWN: ['ACCOUNT', 'warn', '', '', 'One of the requirements below is enough; whether one of them is met is not known.'],
  // The panels of "What do I need" and the three views of Quests & Diaries (the plan's task 8;
  // DIARY_LEVELS_NOTE and QUEST_LENGTH came with task 7, whose goals carry them).
  QUEST_STATES_UNKNOWN: ['ACCOUNT', 'warn', '', '',
    "The sync gives no quest states for this account. They come from the Account Data Exporter plugin in RuneLite; until then you can set a quest's state by hand in Quests & Diaries."],
  QUEST_STATE_MANUAL: ['ACCOUNT', 'info', '', '', 'You set this state by hand: the sync gives none for this quest.'],
  // exact false: n is a lower bound, the quests of no state left out (D9).
  QUEST_FINISHED: ['ACCOUNT', 'info', 'n total exact', '', by('exact', [
    [true, 'You have finished {n} of {total} quests.'],
    [false, 'You have finished at least {n} of {total} quests: the sync gives no state for the others.'],
  ])],
  QUEST_POINTS_HELD: ['ACCOUNT', 'info', 'points exact', '', by('exact', [
    [true, (params) => `You have {points} ${counted(params.points, 'quest point', 'quest points')}.`],
    [false, (params) => `You have at least {points} ${counted(params.points, 'quest point', 'quest points')}: the sync gives no state for some quests.`],
  ])],
  QUEST_PARTS: ['ACCOUNT', 'info', 'n', '', 'Its state is that of its {n} parts, which the sync names one by one.'],
  // text: the item's name; status: found, partial, notFound or unknown (questItem above).
  QUEST_ITEM: ['ACCOUNT', 'info', 'text status', 'have need', questItem],
  // A line of the wiki's list of items that links no item: shown as the wiki writes it.
  QUEST_ITEM_TEXT: ['WIKI', 'info', 'text', '', '{text}'],
  QUEST_ENEMY: ['WIKI', 'info', 'text', '', '{text}'],
  QUEST_START: ['WIKI', 'info', 'text', '', 'Start: {text}.'],
  QUEST_LENGTH: ['WIKI', 'info', 'difficulty length', '', 'Difficulty {difficulty}, length {length}, as the wiki gives them.'],
  QUEST_GUIDE: ['WIKI', 'info', 'at total', '', "Number {at} of {total} in the wiki's Optimal quest guide."],
  QUEST_NOT_IN_GUIDE: ['WIKI', 'info', '', '', "The wiki's Optimal quest guide does not list this quest."],
  // Shown for the ironman modes only; text: the wiki's notes, which end in their own stop.
  QUEST_IRONMAN: ['WIKI', 'info', 'text', '', 'For ironmen the wiki notes: {text}'],
  DIARY_UNKNOWN: ['ACCOUNT', 'warn', '', '',
    'Which diary tiers are done is not known: they come from the Account Data Exporter plugin in RuneLite. Until then you can mark a tier you have done.'],
  DIARY_TIERS_ONLY: ['RULE', 'info', '', '',
    'The Account Data Exporter sends which tiers are done, not which tasks, so GearScape shows what each tier needs and not the tasks you have done.'],
  DIARY_LEVELS_NOTE: ['WIKI', 'info', '', '', "No task of this tier names this level: the wiki lists it for one of the tier's quests or other requirements."],
  DIARY_CLOSEST: ['ESTIMATE', 'info', '', '',
    "Closest for your account by GearScape's estimate, as in Next steps: the tiers not done that are most nearly met and take least time. A requirement only you can confirm does not keep a tier out; it is shown as not known."],
  DIARY_GAP: ['ACCOUNT', 'info', 'quests levels skills other unknown', 'xp', diaryGap],
  // tiers: the names of the earlier tiers ("Easy", "Medium") the sync says are not done.
  DIARY_PREVIOUS: ['ACCOUNT', 'info', 'tiers', '', 'Earlier tiers of this area not done yet: {tiers}.'],
  DIARY_REWARD: ['WIKI', 'info', 'text', '', '{text}'],
  DIARY_REWARD_MILESTONE: ['RULE', 'info', 'milestone', '', 'This unlocks {milestone}, one of the milestones Next steps follows.'],
  DIARY_REWARD_TRAVEL: ['RULE', 'info', 'item', '', '{item} is one of the ways to travel that Getting there can suggest.'],
  CA_UNKNOWN: ['ACCOUNT', 'warn', '', '',
    'Combat Achievements are not known: they come from the Account Data Exporter plugin in RuneLite. Until then you can mark the highest tier you have reached.'],
  CA_TASK: ['WIKI', 'info', 'name tier', 'task', plus('{name} ({tier})', 'task', ': {task}')],
  CA_TASK_DONE: ['ACCOUNT', 'info', '', 'done', caTaskDone],
  CA_TASKS_OFF: ['RULE', 'warn', '', '',
    "The Account Data Exporter sends which Combat Achievement tasks are done only while its option “Combat achievement task list” is on. Turn it on in the plugin's settings in RuneLite, and GearScape shows which tasks are left."],
  CA_POINTS: ['ACCOUNT', 'info', 'points', '', (params) => `You have {points} Combat Achievement ${counted(params.points, 'point', 'points')}.`],
  CA_NEXT: ['ACCOUNT', 'info', 'need tier', '', '{need} more for the {tier} tier.'],
  CA_ALL: ['ACCOUNT', 'info', '', '', 'Every tier is reached.'],
  CA_THRESHOLD_UNKNOWN: ['RULE', 'info', 'tier', '', 'GearScape could not read from the wiki how many points the {tier} tier needs.'],
  CA_POINTS_RULE: ['WIKI', 'info', 'easy medium hard elite master grandmaster', '',
    'The wiki gives each task points by its tier: Easy {easy}, Medium {medium}, Hard {hard}, Elite {elite}, Master {master}, Grandmaster {grandmaster}.'],
  // n: the open tasks of a group, at least 1; points: what they are worth together.
  CA_GROUP_LEFT: ['ACCOUNT', 'info', 'n points', '', refusing(
    (params) => (has(params.n) && !(Number.isInteger(params.n) && params.n > 0) ? 'n' : null),
    (params) => `${params.n === 1 ? '1 task' : '{n} tasks'} left here, worth {points} ${counted(params.points, 'point', 'points')}.`,
  )],
  CA_GROUP_UNKNOWN: ['ACCOUNT', 'info', 'n', '', (params) => (params.n === 1
    ? '1 task here; whether it is done is not known.'
    : '{n} tasks here; which of them are done is not known.')],
  CA_COMPLETION: ['WIKI', 'info', 'pct', '', 'The wiki says {pct}% of the players it counts have done this task.'],
  CA_ORDER: ['RULE', 'info', 'order', '', by('order', {
    completion: "Most commonly completed first, by the wiki's figures.",
    tier: "Easiest tier first, then in the wiki's order: GearScape has no figure of how often players complete these tasks.",
  })],
  CA_NO_SETUP: ['RULE', 'info', 'monster', '', 'GearScape has no setup for {monster}.'],
  // how: what says the account has the milestone (D18): an item found, what gives it done (a quest,
  // or its requirements where it has no item of its own), a Slayer reward bought, or the user's mark.
  MILESTONE_HAVE: ['ACCOUNT', 'info', 'how', '', by('how', {
    found: 'Found in your synced bank.',
    quest: 'Your account has done what gives it.',
    slayer: 'The Slayer reward shop shows it bought.',
    marked: 'You marked this as done.',
  })],

  // 9.13 Upgrades (the stage 3b part 2 plan, section 7, and the rulings of 2026-12-12). "You have" is said
  // of what the synced bank holds, as the setups of "From my bank" wear it.
  // n: at how many bosses. slayer: true where the wiki's general Slayer setup is one of the places.
  UPGRADE_IMPROVES: ['WIKI', 'info', '', 'n slayer', upgradeImproves],
  // row: the wiki's choice the item is, in the list of that setup. current: what is worn there now, and was,
  // the choice that one is; without was it is on no row of the list, without current nothing fills the slot.
  UPGRADE_AT: ['WIKI', 'info', 'boss setup row', 'current was', refusing(
    (params) => (has(params.was) && !(has(params.current) && params.was > params.row) ? 'was' : null),
    (params) => `{boss}, {setup}: wiki choice {row}. ${!has(params.current) ? 'That slot is empty now.'
      : has(params.was) ? 'You have {current}, choice {was}.' : 'You have {current}, which is not on that list.'}`,
  )],
  UPGRADE_ORDER: ['RULE', 'info', '', '',
    'Ordered by how much higher the wiki lists an item than what you have, over the bosses open to you. A weapon counts three times. This says nothing about damage.'],
  // requirement: describeReq() of the item's row of wear-requirements.json. note: what the row adds in the
  // wiki's words.
  UPGRADE_WEAR: ['ACCOUNT', 'info', 'requirement', 'note', plus('To wear it: {requirement}. Met.', 'note', ' The wiki adds: {note}')],
  // says: 'nothing' for a page that names no requirement, 'none' for one that says there is none.
  UPGRADE_WEAR_NONE: ['WIKI', 'info', 'says', 'note', by('says', {
    nothing: plus("The item's wiki page names no requirement to wear it.", 'note', ' The wiki adds: {note}'),
    none: plus("The item's wiki page says that nothing is needed to wear it.", 'note', ' The wiki adds: {note}'),
  })],
  // ironman: true for an ironman's list, which speaks of no trading.
  UPGRADE_HIDDEN: ['ACCOUNT', 'info', '', 'unmet unread unknown noGoal ironman', upgradeHidden],
  UPGRADE_NONE: ['ACCOUNT', 'info', '', '', 'Nothing was found that the wiki lists above your gear and that you can wear now.'],

  // The review of the Upgrades page. step: the group of Next steps the goal of an item to earn stands in,
  // under the heading it has there.
  UPGRADE_EARN_STEP: ['ACCOUNT', 'info', 'step', '', by('step', {
    now: 'Its goal stands in Next steps under Do now.',
    almost: 'Its goal stands in Next steps under Almost there.',
    later: 'Its goal stands in Next steps under Longer term.',
    unknown: 'Its goal stands in Next steps under State not known.',
  })],

  // The focus plan.
  FOCUS_SETUP_COVERAGE: ['ACCOUNT', 'info', 'filled listed', '', 'Your synced bank covers {filled} of {listed} setup slots.'],
  // The text is generic (no gear word) because a skilling boss reaches prepared with no gear to judge.
  FOCUS_PREPARED: ['RULE', 'info', '', '', "You're ready — nothing left to prepare."],
  FOCUS_COMPLETED: ['RULE', 'info', '', '', 'Done.'],
  FOCUS_OPTIONAL_PREMIUM: ['RULE', 'info', '', '', 'Full equipment suggestions are part of GearScape Premium.'],
  FOCUS_GONE: ['RULE', 'info', '', '', 'This focus is no longer available. Choose a new one.'],
  // A goal that meets every requirement but has not been started (goal-only; distinct from prepared).
  FOCUS_READY: ['RULE', 'info', '', '', "You meet every requirement — ready to start."],
  // A focus that waits on the player's own answers (the unknowns Next steps lists); not a settled state, so not in FOCUS_STATE_REASON.
  FOCUS_NEEDS_INPUT: ['RULE', 'info', '', '', 'Needs your answer.'],
  FOCUS_REVIEW_SETUP: ['RULE', 'info', '', '', 'Review your setup for this boss.'],
};

// The one state→reason map the dashboard and the next-steps Focus section both read, so a settled
// focus says the identical sentence in both places. 'active' and 'needs-input' are not here: they
// are built from the plan's own steps, not a fixed sentence (the dashboard strip says FOCUS_NEEDS_INPUT
// for the latter on its own; do not add it here, or Next steps would hide the questions).
export const FOCUS_STATE_REASON = Object.freeze({
  prepared: 'FOCUS_PREPARED', completed: 'FOCUS_COMPLETED', gone: 'FOCUS_GONE', ready: 'FOCUS_READY',
});

const words = (text) => Object.freeze(text === '' ? [] : text.split(' '));

export const REASON_CODES = Object.freeze(
  Object.fromEntries(
    Object.entries(CATALOGUE).map(([code, [provenance, severity, required, optional]]) => [
      code,
      Object.freeze({ provenance, severity, required: words(required), optional: words(optional) }),
    ]),
  ),
);

const SENTENCES = Object.fromEntries(Object.entries(CATALOGUE).map(([code, row]) => [code, row[4]]));

// Parameters that are numbers and are shown through a formatter instead of as they are.
const NUMBER_FORMATS = {
  FOCUS_SETUP_COVERAGE: { filled: formatNumber, listed: formatNumber },
  // Without a time to measure against the age is not known; it is never taken to be zero.
  BANK_AGE: { at: (at, now) => formatDuration(typeof now === 'number' ? now - at : null) },
  PAGE_STALE: { at: formatDay },
  INV_MISSING: { price: formatGp },
  INV_CLASS_FOUND: { have: formatNumber },
  TOOL_BETTER: { price: formatGp },
  INV_SUB_SHORT: { have: formatNumber, need: formatNumber },
  INV_SPARE: { have: formatNumber, need: formatNumber },
  TRIP_FILLED: { n: formatNumber },
  TRIP_EMPTY: { n: formatNumber },
  TRIP_LIMIT: { limit: formatGp },
  GP_GUIDE: { gp: formatGp },
  EXPERIENCE: { kc: formatNumber, pb: formatSeconds },
  // The Wilderness plan's 5.4: a limit, a game value and a level in full, a price or a loss as
  // formatGp gives it. A gain is a bonus as the game shows it, a number all the same.
  KEEP_EMPTY: { limit: formatNumber },
  FILL_STAT: { limit: formatNumber },
  WILDERNESS_BOSS: { minLevel: formatNumber, maxLevel: formatNumber },
  RISK_MODE: { kept: formatNumber, limit: formatNumber },
  RISK_KEPT_RULE: { setting: formatNumber },
  RISK_TOTAL: { gp: formatGp, kept: formatNumber },
  RISK_SPECIAL_LEFT: { limit: formatNumber },
  RISK_WEAPON_UNKEPT: { gp: formatGp, limit: formatNumber, cheaperGp: formatGp },
  RISK_KEPT: { kept: formatNumber, gain: String },
  RISK_KEPT_FREE: { kept: formatNumber },
  RISK_ASSUMED_VALUE: { gp: formatGp },
  RISK_LOSS: { gp: formatGp },
  RISK_LOSS_PRICE: { gp: formatGp },
  RISK_LOSS_UNKNOWN: { value: formatNumber },
  RISK_BUY: { limit: formatNumber },
  RISK_BUY_UNLOCKED: { limit: formatNumber },
  RISK_REQUIRED_BUY: { limit: formatNumber },
  SKIP_RISK_LIMIT: { gp: formatGp, limit: formatNumber },
  SKIP_RISK_UNKNOWN: { value: formatNumber },
  SKIP_RISK_AMMO: { gp: formatGp, stack: formatNumber, limit: formatNumber },
  RISK_AMMO: { gp: formatGp, stack: formatNumber, stackGp: formatGp, limit: formatNumber },
  RISK_AMMO_NO_PRICE: { stack: formatNumber, limit: formatNumber },
  RISK_INV_ITEM: { gp: formatGp, value: formatNumber, limit: formatNumber },
  RISK_INV_TOTAL: { gp: formatGp },
  // The stage 3b part 1 plan, 5.8: counts, levels and experience in full, a rate through formatGp.
  GOAL_MISSING: { more: formatNumber },
  GOAL_UNKNOWN: { more: formatNumber },
  GOAL_LEADS_TO: { n: formatNumber },
  GOAL_WHY: { n: formatNumber, gp: formatGp, need: formatNumber },
  GOAL_SOFT: { more: formatNumber },
  GOAL_SLAYER: { amount: formatNumber },
  GOAL_SKILL: { level: formatNumber, more: formatNumber },
  GOAL_XP: { xp: formatNumber, level: formatNumber },
  GOAL_CA_POINTS: { points: formatNumber, need: formatNumber },
  QUEST_FINISHED: { n: formatNumber, total: formatNumber },
  QUEST_POINTS_HELD: { points: formatNumber },
  QUEST_PARTS: { n: formatNumber },
  QUEST_ITEM: { have: formatNumber, need: formatNumber },
  QUEST_GUIDE: { at: formatNumber, total: formatNumber },
  DIARY_GAP: { quests: formatNumber, levels: formatNumber, skills: formatNumber, other: formatNumber, unknown: formatNumber, xp: formatNumber },
  CA_POINTS: { points: formatNumber },
  CA_NEXT: { need: formatNumber },
  CA_POINTS_RULE: { easy: formatNumber, medium: formatNumber, hard: formatNumber, elite: formatNumber, master: formatNumber, grandmaster: formatNumber },
  CA_GROUP_LEFT: { n: formatNumber, points: formatNumber },
  CA_GROUP_UNKNOWN: { n: formatNumber },
  // A share of players with one decimal: "12.3%".
  CA_COMPLETION: { pct: (pct) => pct.toFixed(1) },
  UPGRADE_IMPROVES: { n: formatNumber },
  UPGRADE_HIDDEN: { unmet: formatNumber, unread: formatNumber, unknown: formatNumber, noGoal: formatNumber },
};

// Two list parameters of one length, the second the prices of the items of the first: the
// sentence writes each item with its price, "Black d'hide body (about 7.4K gp)".
const PRICED_LISTS = { RISK_BUY: { items: 'prices' }, RISK_BUY_UNLOCKED: { items: 'prices' }, RISK_REQUIRED_BUY: { items: 'prices' }, RISK_AMMO: { cheaper: 'prices' } };
// Priced lists whose prices are the wiki's own figures, written without "about".
const EXACT_PRICES = ['RISK_BUY_UNLOCKED'];
const PRICED_FAULT = (code, list, prices) => `${code}: ${list} and ${prices} must be lists of one length, each price a number`;

// A sentence that tells the user what they have or lack, which a synced bank cannot know.
const SAYS_OWN = /you (?:do not|don['\u2019]t) own/i;

const PLACEHOLDER = /\{([A-Za-z0-9]+)\}/g;

const isCode = (code) => typeof code === 'string' && Object.hasOwn(REASON_CODES, code);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value !== '';

// What a parameter may hold: text, a number, yes or no, or a list of texts and numbers. Anything
// else could not be shown, and would not survive the trip to the renderer.
function isValue(value) {
  const shown = (part) => isText(part) || Number.isFinite(part);
  return Array.isArray(value) ? value.every(shown) : shown(value) || typeof value === 'boolean';
}

function severityOf(code, params) {
  if (code === 'MISSING_REQUIRED' && params?.strength !== 'required') return 'warn';
  return REASON_CODES[code].severity;
}

// The sentence of a code for these parameters, placeholders still in it; null when there is none.
function templateOf(code, params) {
  const sentence = SENTENCES[code];
  return typeof sentence === 'function' ? sentence(params) : sentence;
}

// Everything that is wrong with the parameters of a code, as [error class, message] pairs.
// reason() throws the first; checkReason() lists them all. Sharing the rules keeps the two from
// drifting apart.
function* faults(code, params) {
  const { required, optional } = REASON_CODES[code];
  const sentence = SENTENCES[code];
  if (sentence === null) {
    yield [RangeError, `${code} is reserved for stage 2b and has no sentence yet`];
    return;
  }
  if (!isRecord(params)) {
    yield [TypeError, `${code}: params must be an object`];
    return;
  }
  for (const [name, value] of Object.entries(params)) {
    if (!required.includes(name) && !optional.includes(name)) {
      yield [TypeError, `${code}: unlisted parameter "${name}"`];
    } else if (has(value) && !isValue(value)) {
      yield [TypeError, `${code}: parameter "${name}" holds a value that cannot be shown`];
    } else if (has(value) && NUMBER_FORMATS[code]?.[name] && typeof value !== 'number') {
      yield [TypeError, `${code}: parameter "${name}" must be a number`];
    }
  }
  for (const name of required) {
    if (!has(params[name])) yield [TypeError, `${code}: missing required parameter "${name}"`];
  }
  for (const [list, prices] of Object.entries(PRICED_LISTS[code] ?? {})) {
    const items = params[list];
    const amounts = params[prices];
    if (!has(items) || !has(amounts)) continue;
    if (!Array.isArray(items) || !Array.isArray(amounts) || items.length !== amounts.length || !amounts.every(Number.isFinite)) {
      yield [TypeError, PRICED_FAULT(code, list, prices)];
    }
  }
  const template = templateOf(code, params);
  if (template === null) {
    // The parameter no sentence fits: named by the sentence, or worked out from the parameters.
    const selector = typeof sentence.selector === 'function' ? sentence.selector(params) : sentence.selector;
    // A selector that is missing altogether was reported above.
    if (has(params[selector])) {
      yield [RangeError, `${code}: no sentence for ${selector} ${JSON.stringify(params[selector])}`];
    }
    return;
  }
  // Looks at the sentence's own placeholders, never at braces in a value: wiki text may hold one.
  for (const [, name] of template.matchAll(PLACEHOLDER)) {
    if (!has(params[name])) yield [TypeError, `${code}: placeholder {${name}} has no value`];
  }
}

// Lists that are joined with other words than ", ": the steps of a way, one after another; the
// sets and the tab labels of SET_OFFERED as a list is said, each label in quotation marks; the
// classes of a switches tab ("magic and ranged").
const quoted = (text) => `“${text}”`;
const LIST_JOINS = {
  ROUTE_HINT: { methods: ', then ' },
  SKILL_TABLE: { steps: (items) => `${items.slice(0, -1).join(', ')}, then ${items[items.length - 1]}` },
  SET_OFFERED: { sets: (items) => joinedParts(items), tabs: (items) => joinedParts(items.map(quoted)) },
  SWITCHES_TAB: { styles: (items) => joinedParts(items) },
  SWITCHES_OFFERED: { styles: (items) => joinedParts(items) },
};

// The one place a list becomes words: joined with ", " (or what LIST_JOINS says), and the items
// of a priced list each with its price (PRICED_LISTS).
function show(code, name, value, now, params) {
  if (code === 'BANK_AGE' && name === 'source') return sourceLabel(value);
  const format = NUMBER_FORMATS[code]?.[name];
  if (format) return format(value, now);
  const prices = PRICED_LISTS[code]?.[name];
  if (prices !== undefined) {
    const amounts = params[prices];
    if (!Array.isArray(value) || !Array.isArray(amounts) || amounts.length !== value.length || !amounts.every(Number.isFinite)) {
      throw new TypeError(PRICED_FAULT(code, name, prices));
    }
    const about = EXACT_PRICES.includes(code) ? '' : 'about ';
    return value.map((item, at) => `${item} (${about}${formatGp(amounts[at])} gp)`).join(', ');
  }
  const join = LIST_JOINS[code]?.[name];
  // A join of words is applied to a single value as to a list of one.
  if (typeof join === 'function') return join([value].flat().map(String));
  return Array.isArray(value) ? value.join(join ?? ', ') : String(value);
}

// A placeholder with the full stop the sentence puts right behind it, if any.
const PLACEHOLDER_STOP = /\{([A-Za-z0-9]+)\}(\.)?/g;
// What a value may end with that already ends a sentence: a full stop (also of "…", as in "Between
// a Rock..."), a question mark or an exclamation mark.
const ENDS_SENTENCE = /[.!?]$/;

// One pass over the sentence's own placeholders. What is put in is never looked at again, so a
// brace or a "$1" that came in with wiki text stays what it is. A value that ends a sentence of
// its own (wiki text such as "… without a break.", a name such as "Another Slice of H.A.M.") takes
// the place of the sentence's full stop behind it, so that no sentence ends in "..".
function fill(code, template, params, now) {
  return template.replace(PLACEHOLDER_STOP, (_match, name, stop = '') => {
    if (!has(params[name])) throw new TypeError(`${code}: placeholder {${name}} has no value`);
    const shown = show(code, name, params[name], now, params);
    return stop !== '' && ENDS_SENTENCE.test(shown) ? shown : `${shown}${stop}`;
  });
}

// Builds a Reason: { code, params, provenance, severity, sourceUrl? }. Throws a RangeError for a
// code that is not in the catalogue, for FILL_DPS and for a selector value no sentence exists
// for; a TypeError for parameters that are missing, unlisted or not showable. An optional parameter without a value is left out of the result.
export function reason(code, params = {}, sourceUrl) {
  if (!isCode(code)) throw new RangeError(`Unknown reason code: ${String(code)}`);
  for (const [ErrorClass, message] of faults(code, params)) throw new ErrorClass(message);
  if (sourceUrl !== undefined && sourceUrl !== null && !isText(sourceUrl)) {
    throw new TypeError(`${code}: sourceUrl must be text`);
  }

  const { provenance, required, optional } = REASON_CODES[code];
  // Copied in catalogue order, so that the same facts always give the same object.
  const kept = {};
  for (const name of [...required, ...optional]) {
    const value = params[name];
    if (has(value)) kept[name] = Array.isArray(value) ? [...value] : value;
  }
  const built = { code, params: kept, provenance, severity: severityOf(code, kept) };
  if (sourceUrl) built.sourceUrl = sourceUrl;
  return built;
}

// The sentence of a reason as plain text, never markup: escaping is the html tag's job. `now`
// (epoch milliseconds) is what BANK_AGE measures the age against. Throws instead of returning a
// sentence with a hole in it.
export function reasonSentence(reason, { now } = {}) {
  const code = reason?.code;
  if (!isCode(code)) throw new RangeError(`Unknown reason code: ${String(code)}`);
  const params = isRecord(reason.params) ? reason.params : {};
  const template = templateOf(code, params);
  if (template === null) throw new RangeError(`${code} has no sentence for these parameters`);
  // The wiki writes some item names in lower case, and a sentence can start with one.
  const sentence = fill(code, template, params, now);
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

// What is wrong with a reason, as a list of problems; empty for a reason that is well formed and
// whose sentence has a value for every placeholder.
export function checkReason(reason) {
  if (!isRecord(reason)) return ['not a reason'];
  const { code, params } = reason;
  if (!isCode(code)) return [`unknown code ${String(code)}`];

  const problems = [...faults(code, params)].map(([, message]) => message);
  const { provenance } = REASON_CODES[code];
  if (reason.provenance !== provenance) {
    problems.push(`${code}: provenance is ${String(reason.provenance)}, the catalogue says ${provenance}`);
  }
  const severity = severityOf(code, params);
  if (reason.severity !== severity) {
    problems.push(`${code}: severity is ${String(reason.severity)}, the catalogue says ${severity}`);
  }
  if (reason.sourceUrl !== undefined && !isText(reason.sourceUrl)) {
    problems.push(`${code}: sourceUrl is not text`);
  }
  if (problems.length === 0 && SAYS_OWN.test(fill(code, templateOf(code, params), params, 0))) {
    problems.push(`${code}: the sentence says what the user owns, not what was found in the synced bank`);
  }
  return problems;
}
