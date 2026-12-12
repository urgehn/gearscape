// What to pray against what a setup is fought for (the prayer rulings, P2 to P4): one answer for a
// boss, a Slayer task and a monster alike. Where the boss has a row in the curated table
// boss-prayers.json, the answer is that row, read from the wiki's strategy pages; else it is worked
// out by rule from what the monsters attack with (the `attacks` of their MonsterRows, attacks.js).
// Each prayer comes with the Prayer level it is unlocked at and, where the account's level is known
// and too low, how far it falls short. Every line the answer can say has its words in this file.
//
// PrayerAnswer {
//   parts: [Part],         what to pray, in the order to read; [] where no prayer is named, and then
//                          `note` or `missing` says why
//   attacks: [AttackLine], what the monsters attack with, each style once, in the wiki's order; []
//                          where the monsters are not known or attack with nothing
//   note: string|null,     a line about the whole answer: the row's note, or why the rule names no
//                          prayer
//   missing: string|null,  what is not known and why: the attacks, while the monster data at hand was
//                          cached by a build before they were read (it is fetched again)
// } | null                 nothing can be said: no row, and no monster whose attacks the wiki gives
//
// Part { name, pray: [Pray], text, from, source }
//   name:   null for the whole fight; else the phase, form, room or monster(s) it is about
//   pray:   one: keep that one up. Several: from a row, switch between them, the most important
//           first; from the rule, the prayers that block the styles it uses, of which no one blocks
//           them all (the text says so). None: no protection prayer blocks what it does, or none is
//           needed (the text says which).
//   text:   one sentence. A row's sentence, or one of RULE_WORDS below.
//   from:   'wiki': a row of the table, read from the page `source`; 'rule': worked out by the rule
//           from the infobox of the monster page `source`
//   source: the title of that wiki page
// Pray { id, level, lacks }
//   id:     'melee' | 'magic' | 'missiles' (PRAYERS below)
//   level:  the Prayer level the prayer is unlocked at (37, 40, 43: the pages Protect from Magic,
//           Protect from Missiles and Protect from Melee)
//   lacks:  how many levels the account is short of it; null where it has the level, and where its
//           level is not known (then nothing is said)
// AttackLine { kind, label, max, through, prayer }
//   an Attack of attacks.js (kind, label, max, through) with `prayer`: the id of the prayer that
//   blocks it, null for one that goes through prayers, dragonfire, typeless and other. Of one style
//   that several monsters or versions use, `max` is the highest of the wiki's figures, null where
//   one of them has none.
//
// The rule (P3), over the monsters a setup is for (the one picked for a task, where one is):
// a monster whose attacks are of one class a prayer blocks gets that prayer; one whose attacks go
// through prayers only gets none, with the words that say so; one of several classes gets the
// prayers of its classes, with the words that no one of them blocks all. Dragonfire, an attack that
// goes through and a style no prayer is said to block are named in the same sentence. Monsters that
// come out the same are one part; where they differ, each part names its monsters, at most three
// parts (the largest groups first, the rest in the third). A monster whose attacks the wiki does not
// give says nothing.
//
// Nothing here reads a file or the account: the caller hands in the row, the rows of the monsters
// and the account's Prayer level (prayerLevelOf).

// The three protection prayers: the name and the picture of each as the wiki has them, and the level
// they are unlocked at. scripts/data/validate-curated.mjs holds the levels to the saved pages.
export const PRAYERS = Object.freeze({
  melee: Object.freeze({ id: 'melee', name: 'Protect from Melee', level: 43, page: 'Protect from Melee', image: 'Protect from Melee.png' }),
  magic: Object.freeze({ id: 'magic', name: 'Protect from Magic', level: 37, page: 'Protect from Magic', image: 'Protect from Magic.png' }),
  missiles: Object.freeze({ id: 'missiles', name: 'Protect from Missiles', level: 40, page: 'Protect from Missiles', image: 'Protect from Missiles.png' }),
});
export const PRAYER_IDS = Object.freeze(Object.keys(PRAYERS));

// The prayer that blocks a class of attacks.js.
const CLASS_PRAYER = Object.freeze({ melee: 'melee', magic: 'magic', ranged: 'missiles' });
// The skill whose icon stands for an attack's class, and the word for the class in a sentence.
export const CLASS_SKILLS = Object.freeze({ melee: 'Attack', magic: 'Magic', ranged: 'Ranged' });
const STYLE_WORDS = Object.freeze({ melee: 'melee', magic: 'magic', missiles: 'ranged' });

// The words the renderer shows around an answer.
export const PRAYER_WORDS = Object.freeze({
  heading: 'Prayer',
  // Where a part names no prayer.
  none: 'No protection prayer helps',
  // The quiet line under the parts.
  attacksWith: 'Attacks with',
  // A prayer the account is short of: "Needs 43 Prayer, you have 38".
  needs: (pray) => `Needs ${pray.level} Prayer, you have ${pray.level - pray.lacks}`,
  // An attack of that line: "Magic, up to 30", or the label alone where the wiki gives no one figure.
  attack: (attack) => (attack.max === null ? attack.label : `${attack.label}, up to ${attack.max}`),
});

// The sentences of the rule, and the lines of an answer that are not a row's.
export const RULE_WORDS = Object.freeze({
  // One class, and nothing else.
  one: (id) => `Every attack is ${STYLE_WORDS[id]}: ${PRAYERS[id].name} blocks it`,
  // One class beside other things, which a clause below names.
  oneOf: (id) => `${PRAYERS[id].name} blocks the ${STYLE_WORDS[id]} attacks`,
  several: (ids) => `${capital(listWords(ids.map((id) => STYLE_WORDS[id])))} attacks: no one prayer blocks them all`,
  through: 'Protection prayers do not block these attacks',
  dragonfire: 'Dragonfire takes an anti-dragon shield or antifire, not a protection prayer',
  noAttack: 'It does not attack: no protection prayer is needed',
  // The clauses that follow a prayer.
  andDragonfire: 'dragonfire takes an anti-dragon shield or antifire, not a prayer',
  andThrough: (labels) => `no protection prayer blocks the ${listWords(labels)}`,
  andOther: (labels) => `no prayer is said to block what the wiki calls ${listWords(labels.map((label) => `"${label}"`))}`,
  // The name of a part of several monsters: "Ice troll, Mountain troll and 20 more".
  names: (names, more) => (more > 0 ? `${names.join(', ')} and ${more} more` : listWords(names)),
  // The note of an answer whose monsters use no style a prayer is known to block.
  unknownStyles: 'The wiki gives no attack style that a protection prayer blocks.',
  // `missing` while the monster data at hand is older than the attacks.
  oldData: 'What it attacks with comes with the next fetch of the monster data.',
});

// The most parts the rule makes, and the most monsters a part names before "and N more".
export const MAX_RULE_PARTS = 3;
const MAX_NAMES = 3;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const distinct = (values) => [...new Set(values)];
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// "a", "a and b", "a, b and c".
function listWords(words) {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

// skills: the account's section `skills` ({ prayer: { level, xp }, … }), or null. → the account's
// Prayer level, or null where it is not known.
export function prayerLevelOf(skills) {
  const level = isObject(skills) && isObject(skills.prayer) ? skills.prayer.level : null;
  return Number.isInteger(level) && level >= 1 ? level : null;
}

// table: boss-prayers.json, or null. key: a boss key, or null. → the boss's row, or null.
export function prayerRowOf(table, key) {
  if (!isText(key)) return null;
  return listOf(table?.rows).find((row) => isObject(row) && row.key === key) ?? null;
}

// id: a prayer. level: the account's Prayer level, or null. → Pray.
function prayOf(id, level) {
  const need = PRAYERS[id].level;
  return { id, level: need, lacks: level !== null && level < need ? need - level : null };
}

// The prayers of a row's part: the ids it knows, each once.
const knownIds = (ids) => distinct(listOf(ids).filter((id) => Object.hasOwn(PRAYERS, id)));

// --- The attacks ------------------------------------------------------------------------------

// What an attack that goes through is in a sentence: its label in lower case ("typeless ranged").
const labelWord = (attack) => attack.label.toLowerCase();
const blockedBy = (attack) => (attack.through ? null : CLASS_PRAYER[attack.kind] ?? null);

// rows: MonsterRows whose attacks are known. → [AttackLine]: each style once (by kind, label and
// whether it goes through), in the order of first appearance.
function attackLines(rows) {
  const lines = new Map();
  for (const attack of rows.flatMap((row) => row.attacks)) {
    const key = JSON.stringify([attack.kind, attack.label.toLowerCase(), attack.through]);
    const seen = lines.get(key);
    if (seen === undefined) lines.set(key, { kind: attack.kind, label: attack.label, max: attack.max, through: attack.through, prayer: blockedBy(attack) });
    else seen.max = seen.max === null || attack.max === null ? null : Math.max(seen.max, attack.max);
  }
  return [...lines.values()];
}

// attacks: the attacks of one monster, or of a group of them. → { pray: [id] in the order of the
// attacks, dragonfire, through: [label], other: [label], attacks: count }
function verdictOf(attacks) {
  return {
    pray: distinct(attacks.map(blockedBy).filter((id) => id !== null)),
    dragonfire: attacks.some((attack) => attack.kind === 'dragonfire'),
    through: distinct(attacks.filter((attack) => attack.through).map(labelWord)),
    // As the wiki writes them: a word such as "All" or "Various" reads as a sentence's word otherwise.
    other: distinct(attacks.filter((attack) => attack.kind === 'other' && !attack.through).map((attack) => attack.label)),
    attacks: attacks.length,
  };
}

// What sets a monster's verdict apart from another's: the prayers it gets, and where it gets none,
// why. null for one whose styles no prayer is known to block (it says nothing).
function verdictKey(verdict) {
  if (verdict.attacks === 0) return 'no attack';
  if (verdict.pray.length > 0) return [...verdict.pray].sort().join('+');
  if (verdict.through.length > 0) return 'through';
  if (verdict.dragonfire) return 'dragonfire';
  return null;
}

// The words of a verdict's penetrating attacks, each made plain where its bare word is the very
// class of a prayer the same sentence names ("magic"): then "blocks the magic attacks; no prayer
// blocks the magic that goes through prayer" cannot read as blocking and not blocking one thing.
// A typeless label ("typeless ranged") already says it goes through, so it is left as it is.
function throughWords(verdict) {
  const named = new Set(verdict.pray.map((id) => STYLE_WORDS[id]));
  return verdict.through.map((word) => (named.has(word) ? `${word} that goes through prayer` : word));
}

// verdict: of a group. → the sentence of the rule.
function ruleText(verdict) {
  const clauses = [];
  if (verdict.attacks === 0) clauses.push(RULE_WORDS.noAttack);
  else if (verdict.pray.length === 1) {
    const alone = !verdict.dragonfire && verdict.through.length === 0 && verdict.other.length === 0;
    clauses.push(alone ? RULE_WORDS.one(verdict.pray[0]) : RULE_WORDS.oneOf(verdict.pray[0]));
  } else if (verdict.pray.length > 1) clauses.push(RULE_WORDS.several(verdict.pray));
  else if (verdict.dragonfire) clauses.push(RULE_WORDS.dragonfire);
  else clauses.push(RULE_WORDS.through);
  // What the first clause leaves out: dragonfire beside a prayer, else what goes through beside a
  // prayer or dragonfire, else, beside the one prayer the sentence names, what no prayer is said to
  // block. One of them: the line of attacks names the rest.
  if (verdict.pray.length > 0 && verdict.dragonfire) clauses.push(RULE_WORDS.andDragonfire);
  else if (verdict.through.length > 0 && (verdict.pray.length > 0 || verdict.dragonfire)) clauses.push(RULE_WORDS.andThrough(throughWords(verdict)));
  else if (verdict.pray.length === 1 && verdict.other.length > 0) clauses.push(RULE_WORDS.andOther(verdict.other));
  return `${clauses.join('; ')}.`;
}

// rows: MonsterRows whose attacks are known. level: the account's Prayer level. → [Part] of the rule.
function ruleParts(rows, level) {
  // One monster is all the rows of its page and name: its versions. Two monsters that only share a
  // name across pages (Cave kraken#Whirlpool and Kraken#Whirlpool) are not one: merging them would
  // join a blockable style and a penetrating one of the same class into a self-contradictory line.
  const monsters = [...Map.groupBy(rows, (row) => `${row.page}\u0000${row.name}`).values()].map((ofName) => {
    const attacks = ofName.flatMap((row) => row.attacks);
    return { name: ofName[0].name, page: ofName[0].page, attacks, key: verdictKey(verdictOf(attacks)) };
  });
  const groups = [...Map.groupBy(monsters.filter((monster) => monster.key !== null), (monster) => monster.key).values()];
  // The largest group first; groups of one size in the order of their first monster (the data's).
  groups.sort((a, b) => b.length - a.length);
  const kept = groups.length > MAX_RULE_PARTS ? [...groups.slice(0, MAX_RULE_PARTS - 1), groups.slice(MAX_RULE_PARTS - 1).flat()] : groups;
  return kept.map((group) => {
    const verdict = verdictOf(group.flatMap((monster) => monster.attacks));
    const names = group.map((monster) => monster.name);
    return {
      name: kept.length === 1 ? null : RULE_WORDS.names(names.slice(0, MAX_NAMES), Math.max(0, names.length - MAX_NAMES)),
      pray: verdict.pray.map((id) => prayOf(id, level)),
      text: ruleText(verdict),
      from: 'rule',
      source: group[0].page,
    };
  });
}

// row: a row of the table. → [Part] of it, without a part that is no part.
function rowParts(row, level) {
  return listOf(row.parts).filter((part) => isObject(part) && isText(part.text)).map((part) => ({
    name: isText(part.name) ? part.name : null,
    pray: knownIds(part.pray).map((id) => prayOf(id, level)),
    text: part.text,
    from: 'wiki',
    source: isText(part.source) ? part.source : null,
  }));
}

// row: the boss's row of boss-prayers.json (prayerRowOf), or null. monsters: the MonsterRows the
// setup is for (a boss's own, a category's, a monster page's), or null. picked: the monster page
// picked for a task, or null: where some of the rows are of that page, the answer is about them
// alone. level: the account's Prayer level (prayerLevelOf), or null.
// → PrayerAnswer | null
export function prayerAnswer({ row = null, monsters = null, picked = null, level = null } = {}) {
  const all = listOf(monsters).filter((monster) => isObject(monster) && isText(monster.name));
  const ofPicked = isText(picked) ? all.filter((monster) => monster.page === picked) : [];
  const shown = ofPicked.length > 0 ? ofPicked : all;
  const known = Number.isInteger(level) && level >= 1 ? level : null;
  // A copy of the monster data cached before the attacks were read: none of its rows has the field.
  const old = shown.some((monster) => !Object.hasOwn(monster, 'attacks'));
  const withAttacks = old ? [] : shown.filter((monster) => Array.isArray(monster.attacks));
  const attacks = attackLines(withAttacks);
  const missing = old ? RULE_WORDS.oldData : null;

  if (isObject(row)) return { parts: rowParts(row, known), attacks, note: isText(row.note) ? row.note : null, missing };
  if (old) return { parts: [], attacks: [], note: null, missing };
  if (withAttacks.length === 0) return null;
  const parts = ruleParts(withAttacks, known);
  return { parts, attacks, note: parts.length === 0 ? RULE_WORDS.unknownStyles : null, missing: null };
}
