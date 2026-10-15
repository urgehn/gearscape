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
  // noList: true for the weapon of a table that has no weapon list at all.
  FILL_STAT: ['ESTIMATE', 'info', 'basis', 'other lists cls a s t metric value noList', by('basis', {
    // `lists` counts weapon lists, of which a page can have several. Neither weapon stands on
    // a list of this setup (both are fills), so every one of them is another list.
    wikiOrder: (params) => `${unlisted(params)} Chosen because the wiki places it above {other} in {lists} of its other weapon lists.`,
    index: (params) => `${unlisted(params)} Estimated as the strongest {cls} weapon found in your synced bank that this setup can use` +
      ` (attack bonus {a}, strength bonus {s}, speed {t} ${counted(params.t, 'tick', 'ticks')}).`,
    magicOrder: (params) => `${unlisted(params)} Chosen by GearScape's fixed order of magic weapons.`,
    // Said of the items that may fill the slot, not of the whole bank: a piece of a set, task
    // headgear off task and an item of the slot's own wiki list can have more. Magic damage is
    // a percentage.
    slotStat: (params) => `${NOT_ON_LIST} Highest {metric} among the items found in your synced bank that this setup can use` +
      ` ({value}${params.metric === 'magic damage' ? '%' : ''}).`,
  })],
  REQUIRED: ['RULE', 'info', 'against strength', '', by('strength', {
    required: 'Required against {against}.',
    strong: 'Strongly recommended against {against}.',
    recommended: 'Recommended against {against}.',
  })],
  SET_PIECE: ['WIKI', 'info', 'set', '', 'Part of the {set} set, which was found complete in your synced bank.'],
  AMMO_FOR_WEAPON: ['WIKI', 'info', 'weapon row of', '', 'Ammunition for {weapon}. Wiki choice {row} of {of}.'],
  KEEP_EMPTY: ['RULE', 'info', 'why', 'weapon', by('why', {
    twoHanded: 'Empty: {weapon} is two-handed.',
    noneFound: 'Empty: nothing for this slot was found in your synced bank.',
    notNeeded: 'Empty: {weapon} needs no ammunition, and no blessing was found in your synced bank.',
    nothingUseful: 'Empty: nothing found in your synced bank would help in this slot.',
    // A weapon was kept out only because what the monsters are is not known: it may help.
    notKnown: 'Empty: nothing found in your synced bank is known to help in this slot.',
    wikiNone: 'Empty: the wiki leaves this slot empty for this setup.',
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

  // 9.3 Skip reasons (attached to passed-over items)
  NOT_FOUND: ['ACCOUNT', 'info', 'item', '', '{item}: not found in your synced bank.'],
  SKIP_CANT_WEAR: ['ACCOUNT', 'info', 'item requirement have', '', '{item}: needs {requirement}. You have {have}.'],
  SKIP_NOT_ON_TASK: ['ACCOUNT', 'info', 'item state', 'task', by('state', {
    other: '{item}: only works on a matching Slayer task. Your task is {task}.',
    none: '{item}: only works on a Slayer task. You have none.',
    unknown: '{item}: only works on a matching Slayer task. Your task is not known.',
  })],
  SKIP_CONDITION: ['WIKI', 'info', 'item text', '',
    '{item}: the wiki lists it with the note \u201c{text}\u201d, which does not apply to this setup.'],
  SKIP_SET_INCOMPLETE: ['ACCOUNT', 'info', 'item set missing', '',
    '{item}: only useful with the full {set} set. Not found in your synced bank: {missing}.'],
  SKIP_SET_NOT_USED: ['RULE', 'info', 'item set', '',
    "{item}: the {set} set fills fewer slots from the wiki's list than the items chosen here."],
  SKIP_BROKEN: ['ACCOUNT', 'info', 'item', '', '{item}: the copy in your synced bank is broken. Repair it to use it.'],
  SKIP_MARKED_UNUSABLE: ['ACCOUNT', 'info', 'item', '', '{item}: you marked it as something you cannot use.'],
  SKIP_TWO_HANDED: ['RULE', 'info', 'item shield against', '',
    '{item}: two-handed, and {shield} is needed against {against}.'],
  SKIP_LABEL: ['WIKI', 'info', 'item label', '', '{item}: the wiki wrote this setup for {label}.'],
  SKIP_AMMO_KIND: ['RULE', 'info', 'item weapon', '', '{item}: {weapon} cannot use it.'],
  // `rule` is the sentence of a row of the condition table, for an item that row passes over
  // where the wiki wrote no note of its own that could be quoted.
  SKIP_RULE: ['RULE', 'info', 'item rule', '', '{item}: {rule}'],

  // 9.4 Warnings on a picked item
  VARIANT_UNCHARGED: ['ACCOUNT', 'warn', 'item version', '', 'Your {item} is {version}. Make it ready before use.'],
  VARIANT_DEGRADED: ['ACCOUNT', 'warn', 'item version', '', 'Your {item} is degraded ({version}).'],
  LOW_QTY: ['ACCOUNT', 'warn', 'item qty', '', 'Only {qty} {item} found in your synced bank.'],
  AMMO_TIER_UNVERIFIED: ['RULE', 'warn', 'ammo weapon', '', 'GearScape has not checked that {weapon} can fire {ammo}.'],
  // A weapon worn as on any table where a weapon row of the task counts and nothing of it was
  // found (the row's MISSING_REQUIRED is among the blockers): it does not harm the monsters.
  WEAPON_CANNOT_HARM: ['RULE', 'warn', 'item against', '', '{item} does not harm {against}.'],

  // 9.5 Setup-level notes and blockers
  // weapon: the weapon of the table, given where the table opens because a weapon of its own
  // list was found while another table fills more of its lists (amendment 8.2). "Fits your
  // synced bank best" would not be true of it.
  VARIANT_DEFAULT: ['RULE', 'info', 'filled listed', 'weapon', (params) =>
    `Shown first because ${params.weapon === undefined ? 'it fits your synced bank best' : '{weapon}, a weapon the wiki lists for this setup, was found in your synced bank'}` +
    `: {filled} of {listed} ${counted(params.listed, 'slot', 'slots')}` +
    ` ${counted(params.filled, 'is', 'are')} filled from the wiki's list.`],
  VARIANT_USER: ['ACCOUNT', 'info', '', '', 'You chose this setup last time.'],
  VARIANT_GENERIC: ['WIKI', 'info', 'task', '',
    "The wiki has no gear table for {task}. This is the wiki's general Slayer setup."],
  VARIANT_REQUIRES: ['RULE', 'warn', 'requirement status', '', by('status', {
    unmet: 'This setup needs {requirement}, which your account does not have.',
    unknown: 'This setup needs {requirement}. GearScape does not know whether your account has it.',
  })],
  LABEL_MISMATCH: ['WIKI', 'warn', 'label', '', `The wiki wrote this setup for {label}. ${NONE_FOUND}`],
  MULTI_STYLE: ['WIKI', 'info', '', '',
    'The wiki wrote this setup for switching between styles. Switch items are listed under each slot.'],
  ON_TASK: ['ACCOUNT', 'info', 'task', 'mode', byMode(
    (params) => `You are on ${articleOf(params.task)}{task} task, so task-only items are included.`,
    (params) => `You are on ${articleOf(params.task)}{task} task.`,
  )],
  ON_TASK_UNKNOWN: ['ACCOUNT', 'warn', '', 'mode',
    byMode('Your Slayer task is not known, so task-only items are left out.', 'Your Slayer task is not known.')],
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
  WILDERNESS_TASK: ['ACCOUNT', 'warn', 'master', '', '{master} assigned this task, so it must be done in the Wilderness.'],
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
  // many of the items the wiki packs were not (amendment 10.6). It opens the list of them.
  INV_NOT_FOUND: ['ACCOUNT', 'info', 'n', '', (params) => (params.n === 1
    ? "{n} item from the wiki's inventory was not found in your synced bank."
    : "{n} items from the wiki's inventory were not found in your synced bank.")],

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
  GEAR_OK: ['ACCOUNT', 'info', 'filled listed weapon row', '', (params) =>
    `{filled} of {listed} ${counted(params.listed, 'slot', 'slots')} filled from the wiki's list,` +
    ' including the weapon ({weapon}, wiki choice {row}).'],
  GEAR_GAP: ['ACCOUNT', 'warn', 'variant', '', "None of the wiki's weapons for {variant} was found in your synced bank."],
  SUPPLY_MISSING: ['ACCOUNT', 'warn', 'clsText', '', `The wiki's inventory has {clsText}. ${NONE_FOUND}`],
  EXPERIENCE: ['ACCOUNT', 'info', 'kc', 'pb', plus('Kill count {kc}.', 'pb', ' Best time {pb}.')],
  EXPERIENCE_NONE: ['ACCOUNT', 'info', '', '', 'No kills recorded.'],
  CA_PROGRESS: ['ACCOUNT', 'info', 'done total', '', 'Combat Achievements here: {done} of {total}.'],
  // `page` names the guide the rate is from; the sentence does not show it.
  GP_GUIDE: ['WIKI', 'info', 'gp page', '', "Wiki guide rate: {gp} gp per hour with the guide's own setup."],

  // 9.8 Slayer, skilling and upgrade lines
  // amount: how many are to be killed. A source that does not say is not read as 0.
  SLAYER_TASK_CHANGED: ['ACCOUNT', 'info', 'task', 'amount', (params) =>
    (has(params.amount) ? 'New Slayer task: {amount} {task}.' : 'New Slayer task: {task}.')],
  SLAYER_TASK_DONE: ['ACCOUNT', 'info', 'task', '', 'Slayer task finished: {task}.'],
  SLAYER_LAG: ['RULE', 'info', '', '',
    'Without the Account Data Exporter plugin a new task can show up to five minutes late.'],
  KIT_TOOL_BEST: ['ACCOUNT', 'info', 'kind tool level', '',
    'Best {kind} found in your synced bank that you can use: {tool} (level {level}).'],
  KIT_TOOL_NEXT: ['WIKI', 'info', 'tool level have', '', 'Next: {tool} at level {level}. You have {have}.'],
  KIT_TOOL_NONE: ['ACCOUNT', 'warn', 'kind', '', 'No {kind} was found in your synced bank.'],
  KIT_OUTFIT: ['ACCOUNT', 'info', 'set found total', '', (params) =>
    `{set}: {found} of {total} ${counted(params.total, 'piece', 'pieces')} found in your synced bank.`],
  KIT_ITEM: ['ACCOUNT', 'info', 'item found', '', by('found', [
    [true, '{item}: found in your synced bank.'],
    [false, '{item}: not found in your synced bank.'],
  ])],
  GUIDE_COVERAGE: ['WIKI', 'info', 'page withSetups methods', '', (params) => {
    if (params.methods !== 1) return 'The wiki guide {page} describes {methods} methods and gives a setup for {withSetups} of them.';
    return `The wiki guide {page} describes {methods} method and gives ${params.withSetups === 1 ? 'a' : 'no'} setup for it.`;
  }],
  GUIDE_NONE: ['WIKI', 'info', 'page', '', 'The wiki guide {page} gives no gear or inventory setups.'],
  UPGRADE_IMPROVES: ['WIKI', 'info', 'n examples', '', (params) => (params.n === 1
    ? "Higher on the wiki's list than your current pick at {n} activity: {examples}."
    : "Higher on the wiki's list than your current pick at {n} activities, for example {examples}.")],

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
};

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
  // Without a time to measure against the age is not known; it is never taken to be zero.
  BANK_AGE: { at: (at, now) => formatDuration(typeof now === 'number' ? now - at : null) },
  PAGE_STALE: { at: formatDay },
  INV_MISSING: { price: formatGp },
  INV_CLASS_FOUND: { have: formatNumber },
  GP_GUIDE: { gp: formatGp },
  EXPERIENCE: { kc: formatNumber, pb: formatSeconds },
};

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

// Lists that are joined with other words than ", ": the steps of a way, one after another.
const LIST_JOINS = { ROUTE_HINT: { methods: ', then ' } };

function show(code, name, value, now) {
  if (code === 'BANK_AGE' && name === 'source') return sourceLabel(value);
  const format = NUMBER_FORMATS[code]?.[name];
  if (format) return format(value, now);
  return Array.isArray(value) ? value.join(LIST_JOINS[code]?.[name] ?? ', ') : String(value);
}

// One pass over the sentence's own placeholders. What is put in is never looked at again, so a
// brace or a "$1" that came in with wiki text stays what it is.
function fill(code, template, params, now) {
  return template.replace(PLACEHOLDER, (_match, name) => {
    if (!has(params[name])) throw new TypeError(`${code}: placeholder {${name}} has no value`);
    return show(code, name, params[name], now);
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
  return fill(code, template, params, now);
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
