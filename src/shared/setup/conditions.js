// Conditions (amendment 7): when an item of a wiki gear list applies. They come from two
// places. The condition table names items that carry a condition wherever the wiki lists them:
// a Slayer helmet works on a task, a Void piece with its full set. And the wiki's own notes and
// remarks next to an item are read into a condition where they plainly state one; every other
// note stays text, which is shown and never evaluated.
//
// Condition, each with source: 'table'|'footnote'|'annotation'|'label', an optional sourceUrl,
// and, when it was read from a note or a remark, the `text` it came from:
//   { t: 'onTask', category? } | { t: 'setComplete', set } | { t: 'targetAttribute', attr }
//   { t: 'withWeapon', anyOf?: [itemId], category?: [string], hands?: 1|2 }
//   { t: 'location', area } | { t: 'diary', area, tier } | { t: 'quest', quest }
//   { t: 'skill', skill, level } | { t: 'unlock', id }
//   { t: 'any'|'all', of: [Condition] } | { t: 'not', of: Condition } | { t: 'text', text }
//
// A condition can take an item out of a setup, with a stated reason. So a note is read into
// one only where it says so of the item it stands on; in doubt it stays text.

import { evaluateReq } from '../requirements/evaluate.js';
import { reqContext } from './context.js';

// The rows of the condition table that other code asks for by what they are.
const TASK_HEADGEAR_ROWS = [1, 2];
const SALVE_ROW = 3;
// The source of a variant that is a table of the wiki's general Slayer setup (activity.js).
const GENERIC_SOURCE = 'wikiGeneric';
// The combat classes the helm of the Void set comes in.
const SET_CLASSES = ['melee', 'ranged', 'magic'];
// The bows the wiki means by "full crystal": the set only pays off with one of them. The
// corrupted Bow of Faerdhinen comes with the name of the bow, through the table of equivalents.
const CRYSTAL_BOWS = ['Bow of Faerdhinen', 'Crystal bow'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const byNumber = (a, b) => a - b;
const own = (record, key) => (isObject(record) && typeof key === 'string' && Object.hasOwn(record, key) ? record[key] : undefined);

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

// itemConditions: the curated condition table { rows }. index: the wiki item index.
// equipmentSets: the curated sets table { sets } (equipment-sets.json), the one source of every
// set; without it the index holds no set. groups: the group table with the table of equivalents
// (resolveGroups()), or null: a name of a companion or an enhancer also stands for the items that
// table counts as it (the corrupted Bow of Faerdhinen for the Bow of Faerdhinen), and without it
// for its own versions alone. The pieces of a set are their own names alone.
// The item names of the tables are equipment.json names. They become ids through
// index.equipmentIdsOfName, whatever the version, and where a row or a set says withAliases also
// through the alias file, so that a recoloured Slayer helmet is a Slayer helmet.
// → ConditionIndex {
//     rowsOf(itemId)         → [{ id, rule, condition, effect, validated }], the rows that name the id;
//                            rule is the row's own sentence about when the item applies, null for a row
//                            without one; validated says whether that rule was read on the item's page
//                            (only the word true does). A row that is not validated still passes an
//                            item over, and no sentence is made from it.
//     sets                   the gate sets, whose pieces are worn with the full set only:
//                            { [setId]: { label, pieces, withWeapon: [itemId] } }; a piece is
//                            { slot, names: [string], ids: [itemId] }, and the helm of the Void set
//                            { slot: 'head', names: { melee, ranged, magic }, byClass: { melee, ranged, magic } };
//                            withWeapon: the ids of the companion (the bows of crystal armour), else []
//     allSets                every set of the table, gate and bonus, in its order:
//                            { [setId]: { id, label, tabLabel, kind, styles, pieces, companion, enhancer,
//                            clashes, effect, enhancedEffect, sourceUrl } }; pieces as in `sets`;
//                            companion and enhancer null or { slot, names: [string], ids: [itemId] };
//                            sourceUrl the first source of the set
//     setOf(itemId)          → the gate set the id is a piece of, or null
//     setsOf(itemId)         → [setId]: every set of the table the id is a piece of, in table order
//     setWeaponOf(itemId)    → the gate set the id is the companion of (a bow of the crystal set), or null
//     isTaskHeadgear(itemId) → rows 1 and 2
//     isSalve(itemId)        → row 3
//   }
// Every lookup answers for the id itself, not for its item family, with one exception: an id
// that has neither an equipment row nor an alias answers as the copy of its item page that has
// one, so that a locked and broken Void top is a Void top. The index holds Maps and stays in
// the main process; what it answers with is frozen.
export function buildConditionIndex(itemConditions, index, equipmentSets = null, groups = null) {
  const tableRows = listOf(itemConditions?.rows).filter(isObject);
  const tableSets = isObject(equipmentSets?.sets) ? equipmentSets.sets : {};

  function idsOfNames(names, withAliases) {
    const named = listOf(names).filter(isText).flatMap((name) => index.equipmentIdsOfName(name));
    const ids = new Set(named);
    if (withAliases) named.flatMap((id) => index.aliasesOf(id)).forEach((id) => ids.add(id));
    return [...ids].sort(byNumber);
  }

  // The ids of a companion's or an enhancer's names, with those of the items the table of
  // equivalents counts as one of them, and their aliases where the set counts aliases.
  function idsWithEquivalents(names, withAliases) {
    const also = typeof groups?.also === 'function' ? listOf(names).filter(isText).flatMap((name) => groups.also(name)) : [];
    const ids = new Set([...idsOfNames(names, withAliases), ...also]);
    if (withAliases) also.flatMap((id) => index.aliasesOf(id)).forEach((id) => ids.add(id));
    return [...ids].sort(byNumber);
  }

  // The id whose rows an id answers with.
  const standsFor = (id) => (index.hasRowOrAlias(id) ? id : index.pageBaseId(id) ?? id);

  // The ids with the copies of their item pages that answer as one of them. A set is looked
  // for in a bank by these, so the copy a bank really holds is found, and found as what it is.
  function withPageCopies(ids) {
    const all = new Set(ids);
    for (const id of ids) {
      for (const copy of index.family(id)) {
        if (!all.has(copy) && !index.hasRowOrAlias(copy) && ids.includes(index.pageBaseId(copy))) all.add(copy);
      }
    }
    return [...all].sort(byNumber);
  }

  const rowsById = new Map();
  for (const row of tableRows) {
    if (!isObject(row.condition)) continue;
    const [sourceUrl] = [row.source].flat().filter(isText);
    const entry = deepFreeze({
      id: row.id,
      rule: isText(row.rule) ? row.rule.trim() : null,
      condition: { ...row.condition, source: 'table', ...(sourceUrl ? { sourceUrl } : {}) },
      effect: isObject(row.effect) ? { ...row.effect } : null,
      validated: row.validated === true,
    });
    for (const id of idsOfNames(row.items, row.withAliases === true)) {
      if (rowsById.has(id)) rowsById.get(id).push(entry);
      else rowsById.set(id, [entry]);
    }
  }

  // A set says whether its names count their aliases; for a gate set the validator holds that
  // to the row that asks for the set.
  const allSets = new Map();
  const sets = new Map();
  const setOfId = new Map();
  const setsOfId = new Map();
  const weaponOfId = new Map();
  for (const [setId, set] of Object.entries(tableSets)) {
    if (!isObject(set)) continue;
    const aliases = set.withAliases === true;
    const group = (names) => withPageCopies(idsOfNames(names, aliases));
    const perClass = (read) => Object.fromEntries(SET_CLASSES.map((cls) => [cls, read(cls)]));
    // A set whose kind is not known gates nothing: its pieces stay items of their own.
    const kind = set.kind === 'gate' ? 'gate' : 'bonus';

    const pieces = listOf(set.pieces).filter(isObject).map((piece) => (isObject(piece.byClass)
      ? {
        slot: piece.slot,
        names: perClass((cls) => listOf(piece.byClass[cls]).filter(isText)),
        byClass: perClass((cls) => group(piece.byClass[cls])),
      }
      : { slot: piece.slot, names: listOf(piece.anyOf).filter(isText), ids: group(piece.anyOf) }));
    const extra = (field) => (isObject(set[field])
      ? { slot: set[field].slot, names: listOf(set[field].anyOf).filter(isText), ids: idsWithEquivalents(set[field].anyOf, aliases) }
      : null);
    const companion = extra('companion');
    const sources = [set.source].flat().filter(isText);
    const [sourceUrl = null] = sources;
    // The page of a title, where it is among the pages the set was read from.
    const urlOf = (title) => (isText(title) ? sources.find((url) => url.endsWith(`/${title.replaceAll(' ', '_')}`)) ?? null : null);
    const enhancer = extra('enhancer');
    const upgrade = isObject(set.upgrade)
      ? {
        label: isText(set.upgrade.label) ? set.upgrade.label : setId,
        pieces: listOf(set.upgrade.pieces).filter(isObject).map((piece) => ({ slot: piece.slot, names: listOf(piece.anyOf).filter(isText), ids: group(piece.anyOf) })),
        effect: isObject(set.upgrade.effect) ? JSON.parse(JSON.stringify(set.upgrade.effect)) : null,
        sourceUrl: urlOf(set.upgrade.page),
      }
      : null;

    allSets.set(setId, {
      id: setId,
      label: isText(set.label) ? set.label : setId,
      tabLabel: isText(set.tabLabel) ? set.tabLabel : setId,
      kind,
      styles: listOf(set.styles).filter((style) => SET_CLASSES.includes(style)),
      pieces,
      companion,
      enhancer: enhancer === null ? null : { ...enhancer, sourceUrl: urlOf(enhancer.names[0]) },
      clashes: listOf(set.clashes).filter(isText),
      effect: isObject(set.effect) ? JSON.parse(JSON.stringify(set.effect)) : null,
      enhancedEffect: isText(set.enhancedEffect) ? set.enhancedEffect : null,
      upgrade,
      sourceUrl,
    });
    const pieceIds = [...new Set(pieces.flatMap((piece) => piece.ids ?? Object.values(piece.byClass).flat()))];
    for (const id of pieceIds) setsOfId.set(id, [...(setsOfId.get(id) ?? []), setId]);
    if (kind !== 'gate') continue;

    const withWeapon = companion?.ids ?? [];
    sets.set(setId, { label: allSets.get(setId).label, pieces, withWeapon });
    for (const id of pieceIds) if (!setOfId.has(id)) setOfId.set(id, setId);
    for (const id of withWeapon) if (!weaponOfId.has(id)) weaponOfId.set(id, setId);
  }

  const rowsOf = (id) => [...(rowsById.get(standsFor(id)) ?? [])];

  return {
    rowsOf,
    sets: deepFreeze(Object.fromEntries(sets)),
    allSets: deepFreeze(Object.fromEntries(allSets)),
    setOf: (id) => setOfId.get(standsFor(id)) ?? null,
    setsOf: (id) => [...(setsOfId.get(standsFor(id)) ?? [])],
    setWeaponOf: (id) => weaponOfId.get(standsFor(id)) ?? null,
    isTaskHeadgear: (id) => rowsOf(id).some((row) => TASK_HEADGEAR_ROWS.includes(row.id)),
    isSalve: (id) => rowsOf(id).some((row) => row.id === SALVE_ROW),
  };
}

// A pattern for one of several phrases as whole words, in any case.
const words = (phrases, flags = 'iu') => new RegExp(`(?<![\\p{L}\\p{N}])(?:${phrases})(?![\\p{L}\\p{N}])`, flags);
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const TASK = words('tasks?');
const TASK_WORDS = words('on|while|when|if|only|assigned');
const SET_PHRASES = [
  ['void', words('full void|full elite void|full void knight equipment|full set of void')],
  ['crystal', words('full crystal|full set of crystal armour|crystal set')],
  ['dharok', words('full dharok')],
  ['shayzien5', words('full tier-5 shayzien|full shayzien')],
];
// What the wiki writes on the bow itself of the armour it is for ("Only use with crystal armour", "With crystal
// armour", "Only stronger than blowpipe if wearing crystal armour"), where it does not say "full". A note that
// sets the armour aside ("With or without crystal armour") asks for nothing.
const WITH_CRYSTAL = /^\s*(?:only\b[^.]*|(?:use\s+)?with\s+(?:(?:the\s+)?bow of faerdhinen and\s+)?)\bcrystal (?:armour|equipment)\b/iu;
const USING = words('if using|only with|only when using|only if bringing', 'giu');
const ELITE_KOUREND = words('elite kourend');
// Between the alternatives of a list: a comma, a slash, the word "or".
const BETWEEN_ALTERNATIVES = /,|\/|(?<![\p{L}\p{N}])or(?![\p{L}\p{N}])/iu;
// A remark that begins with one of the signs that separate items is the rest of its cell
// ("/ None if using a two-handed weapon"), not a word about the item before it.
const STARTS_WITH_SIGN = /^\s*[/+>&]/;
// "Bosses" is a Slayer category of every boss and says nothing about which monster is meant.
const NO_MONSTER = 'bosses';

// The one Slayer category a text names, also without its final "s"; null when it names none
// or more than one. A text that names several ("on a blue dragon, zombie, or Vorkath slayer
// task") lists the tasks of the monster itself, and asks for no single one of them. A longer
// category is looked for first and taken out, so that "Fossil Island Wyverns" is not also
// "Wyverns".
function categoryNamed(text, categories) {
  const longestFirst = listOf(categories)
    .filter((category) => isText(category) && lower(category) !== NO_MONSTER)
    .sort((a, b) => b.length - a.length);
  const named = [];
  let rest = text;
  for (const category of longestFirst) {
    const pattern = words(`${escaped(category.trim().replace(/s$/i, ''))}s?`, 'giu');
    if (!pattern.test(rest)) continue;
    named.push(category);
    rest = rest.replace(pattern, ' / ');
  }
  return named.length === 1 ? named[0] : null;
}

const hasIds = (ref) => isObject(ref) && ref.kind !== 'text' && listOf(ref.itemIds).length > 0;

// One alternative of a list of weapons, as a part of a withWeapon condition; null when the
// words name no weapon.
function weaponNamed(phrase, env) {
  const name = phrase.replace(/^(?:an?|the)\s+/i, '').trim();
  const key = name.toLowerCase();
  if (key === '') return null;

  const listed = typeof env.namesOnTable === 'function' ? env.namesOnTable(key) : null;
  if (hasIds(listed)) return { anyOf: listed.itemIds };
  if (/^crossbows?$/.test(key)) return { category: 'Crossbow' };
  if (/^bows?$/.test(key)) return { category: 'Bow' };
  const hands = /^(one|1|two|2)-handed(?: weapons?)?$/.exec(key);
  if (hands) return { hands: hands[1] === 'one' || hands[1] === '1' ? 1 : 2 };

  // Any other weapon by its name. `resolve` reads a name as a weapon, so slotOk says whether
  // it is one: "if using the Serpentine helm" names no weapon. A single word is not looked up:
  // "a staff", "a scythe" and "a harpoon" are kinds of weapons in a note, and each is also the
  // name of one plain item.
  const blowpipe = /^blowpipes?$/.test(key);
  if (typeof env.resolve !== 'function' || !(blowpipe || /\s/.test(name))) return null;
  const ref = env.resolve(blowpipe ? 'Toxic blowpipe' : name);
  return hasIds(ref) && ref.slotOk === true ? { anyOf: ref.itemIds } : null;
}

// "if using X", where X runs to the next full stop and is a list of weapons: every one of
// them counts. X that holds anything that is no weapon ("a toxic blowpipe or Dizana's quiver")
// cannot be read as "one of these weapons", and gives nothing.
function weaponCondition(text, env) {
  for (const match of text.matchAll(USING)) {
    const rest = text.slice(match.index + match[0].length);
    const named = rest.slice(0, `${rest}.`.indexOf('.')).split(BETWEEN_ALTERNATIVES).map((part) => part.trim()).filter((part) => part !== '');
    const weapons = named.map((part) => weaponNamed(part, env));
    if (weapons.length === 0 || weapons.includes(null)) continue;

    const anyOf = [...new Set(weapons.flatMap((weapon) => weapon.anyOf ?? []))].sort(byNumber);
    const category = [...new Set(weapons.flatMap((weapon) => weapon.category ?? []))];
    const hands = [...new Set(weapons.flatMap((weapon) => weapon.hands ?? []))];
    // One-handed or two-handed is every weapon.
    if (hands.length > 1) continue;
    return {
      t: 'withWeapon',
      ...(anyOf.length > 0 ? { anyOf } : {}),
      ...(category.length > 0 ? { category } : {}),
      ...(hands.length === 1 ? { hands: hands[0] } : {}),
    };
  }
  return null;
}

function crystalCondition(env) {
  const set = { t: 'setComplete', set: 'crystal' };
  const bows = typeof env.resolve === 'function' ? CRYSTAL_BOWS.map((name) => env.resolve(name)).filter(hasIds) : [];
  if (bows.length === 0) return set;
  return { t: 'all', of: [set, { t: 'withWeapon', anyOf: [...new Set(bows.flatMap((ref) => ref.itemIds))].sort(byNumber) }] };
}

// The condition a text states, by the first row of amendment 7.3 that matches.
function readText(text, env) {
  // What the condition table says of the item the text stands on. A text about a Slayer task
  // makes a task condition only for task headgear, and a text about a set only for an item of
  // that set: the wiki puts one footnote on several items ("Only on a blue dragon … task" on
  // the Slayer helmet and on the amulets beside it), and compares items in its notes
  // ("Blowpipe outperforms full crystal …"). Without `item` every row may match.
  const item = isObject(env.item) ? env.item : null;
  if (STARTS_WITH_SIGN.test(text)) return { t: 'text' };

  if ((item === null || item.taskHeadgear === true) && TASK.test(text) && TASK_WORDS.test(text)) {
    const category = categoryNamed(text, env.categories) ?? (isText(env.category) ? env.category : null);
    return category === null ? { t: 'onTask' } : { t: 'onTask', category };
  }
  for (const [set, phrase] of SET_PHRASES) {
    if (!phrase.test(text) || (item !== null && !listOf(item.sets).includes(set))) continue;
    return set === 'crystal' ? crystalCondition(env) : { t: 'setComplete', set };
  }
  if (listOf(item?.companionOf).includes('crystal') && WITH_CRYSTAL.test(text)) return crystalCondition(env);
  const weapon = weaponCondition(text, env);
  if (weapon) return weapon;
  if (ELITE_KOUREND.test(text)) return { t: 'diary', area: 'Kourend & Kebos', tier: 'elite' };
  return { t: 'text' };
}

// text: one footnote or one inline remark of an item. source: 'footnote' | 'annotation'.
// env: { namesOnTable(lowerCaseName) → ItemRef|null   a weapon the same table lists
//        category: string|null                         the Slayer category of the activity
//        categories: [string]                          every Slayer category of the monster data
//        resolve(name) → ItemRef                       a name read as a weapon
//        item?: { taskHeadgear: boolean, sets: [setId], companionOf?: [setId] } }   what the item the
//                                                      text stands on is; companionOf: the sets it is the weapon of
// → [Condition]: one condition, or none for a text that is none. The condition carries its
// `source` and the `text` it came from, whichever row matched.
export function conditionsFromText(text, source, env) {
  if (!isText(text)) return [];
  return [{ ...readText(text, isObject(env) ? env : {}), source, text }];
}

// set: one entry of ConditionIndex.sets or ConditionIndex.allSets. ownership: from
// createOwnership(). combatClass: the class of the variant; the helm of the Void set must be the
// one of that class, and any helm counts for 'mixed' and null.
// → { complete, missing: [string], bySlot: { [slot]: Found } }
// A piece group is satisfied by a found copy that is neither broken nor marked as unusable; an
// uncharged one counts. `missing` names each unsatisfied group by one item: a group of several
// items by its last, since the sets table lists a group best first and the last is the piece the
// others are made from (the Void knight top of the Elite void top); the Void helm by the helm of
// the first class asked for. While the bank is unknown the set is not complete, and nothing is
// called missing.
export function setStatus(set, ownership, combatClass) {
  const status = { complete: false, missing: [], bySlot: {} };
  const pieces = listOf(set?.pieces);
  if (!ownership || pieces.length === 0) return status;

  const bankKnown = ownership.bankKnown === true;
  const classes = SET_CLASSES.includes(combatClass) ? [combatClass] : SET_CLASSES;
  let satisfied = 0;
  for (const piece of pieces) {
    const ids = piece.byClass ? classes.flatMap((cls) => piece.byClass[cls]) : piece.ids;
    const named = piece.byClass ? classes.flatMap((cls) => piece.names[cls])[0] : piece.names.at(-1);
    const found = ownership.find({ itemIds: ids });
    if (found && !found.marked && found.cls !== 'broken') {
      status.bySlot[piece.slot] = found;
      satisfied += 1;
    } else if (bankKnown && named !== undefined) {
      status.missing.push(named);
    }
  }
  status.complete = bankKnown && satisfied === pieces.length;
  return status;
}

// The lists an item of a worn slot is worn from: the two weapon lists for the weapon slot. The
// special-attack list is none of them: what it names is carried, not worn.
const wornListsOf = (slot) => (slot === 'weapon' ? ['weapon', 'twoHanded'] : [slot]);
// Every alternative of the lists of a slot, in any row, part or tier.
const altsOfSlot = (variant, slot) => wornListsOf(slot).flatMap((list) => altsOf(variant?.gear?.slots?.[list]));
// The ids a group of a set stands for, the Void helm by the classes asked for.
const groupIds = (group, classes) => new Set(group?.byClass ? classes.flatMap((cls) => listOf(group.byClass[cls])) : listOf(group?.ids));
const naming = (alt, ids) => alt?.ref?.kind !== 'text' && alt?.ref?.slotOk === true && listOf(alt.ref.itemIds).some((id) => ids.has(id));

// variant: a variant of an activity. set: one entry of ConditionIndex.sets or allSets.
// combatClass: the class of the variant, as setStatus() takes it.
// → whether the variant's lists name the set (the set alternative plan, D16): every piece group has
// an alternative, in any row, part or tier, in the lists of its slot (both weapon lists for a
// weapon piece); of the Void helm the one of the class, any helm for 'mixed' and null. The special
// list counts for nothing, and the companion is no piece: the walk and the set tabs ask for it
// themselves. False for a set that has no pieces.
export function namesSet(variant, set, combatClass) {
  const pieces = listOf(set?.pieces);
  if (pieces.length === 0) return false;
  const classes = SET_CLASSES.includes(combatClass) ? [combatClass] : SET_CLASSES;
  return pieces.every((piece) => {
    const ids = groupIds(piece, classes);
    return altsOfSlot(variant, piece.slot).some((alt) => naming(alt, ids));
  });
}

// variant, set: as namesSet() takes them.
// → the wiki name of the first alternative of the variant's lists that stands for a piece of the
// set, or for its companion, and carries a footnote that names the set's enhancer, in any case,
// as whole words ("With Karil's crossbow, full set of Karil's armour, and Amulet of the Damned"
// on Karil's crossbow at Zulrah); null where none does (D14). The pieces in the set's order, then
// the companion; of each, the lists of its slot in the order of a cell's rows as the variant holds
// them. A note on the enhancer itself, or on an item that is no piece, does not count.
export function enhancerNoteOf(variant, set) {
  const names = listOf(set?.enhancer?.names).filter(isText);
  if (names.length === 0) return null;
  const said = names.map((name) => words(escaped(name.trim())));
  const groups = [...listOf(set.pieces), ...(isObject(set.companion) ? [set.companion] : [])];
  for (const group of groups) {
    const ids = groupIds(group, SET_CLASSES);
    const noted = altsOfSlot(variant, group.slot)
      .find((alt) => naming(alt, ids) && listOf(alt.notes).some((note) => isText(note?.text) && said.some((pattern) => pattern.test(note.text))));
    if (noted) return noted.ref.wikiName;
  }
  return null;
}

// → whether a footnote of the variant asks for the set's enhancer (enhancerNoteOf()).
export const enhancerNoted = (variant, set) => enhancerNoteOf(variant, set) !== null;

const categoryKey = (category) => lower(category).replace(/s$/, '');

function onTask(cond, call) {
  const answer = call?.taskCtx?.onTask;
  if (answer === false) return 'unmet';
  if (answer !== true) return 'unknown';
  // A note may name the task it means ("Only on a Wyrm slayer task"). When the account's task
  // was matched through a category too, the two must be the same one. When either is not
  // known, the match of the activity itself is all there is.
  const wanted = categoryKey(cond.category);
  const matched = categoryKey(call.taskCtx.category);
  return wanted !== '' && matched !== '' && wanted !== matched ? 'unmet' : 'met';
}

function setComplete(cond, ctx, call, state) {
  if (ctx?.ownership?.bankKnown !== true) return 'unknown';
  let status = own(state?.sets, cond.set);
  if (!status) {
    const set = own(ctx.conditionIndex?.sets, cond.set);
    if (!set) return 'unknown';
    status = setStatus(set, ctx.ownership, call?.variant?.combatClass ?? null);
  }
  return status.complete === true ? 'met' : 'unmet';
}

function withWeapon(cond, ctx, state) {
  const weapon = state?.weapon;
  if (!weapon) return 'unknown';
  // By family: an empty blowpipe is a blowpipe.
  const family = typeof ctx?.index?.family === 'function' ? ctx.index.family(weapon.id) : [];
  const byId = listOf(cond.anyOf).some((id) => id === weapon.id || family.includes(id));
  const byCategory = isText(weapon.row?.category) && listOf(cond.category).includes(weapon.row.category);
  const byHands = cond.hands === (weapon.row?.isTwoHanded === true ? 2 : 1);
  return byId || byCategory || byHands ? 'met' : 'unmet';
}

function targetAttribute(cond, ctx, call, state) {
  // The wiki lists the item for this very setup: it knows what is fought there. Its general
  // Slayer setup is one table for every task and knows nothing of this one, so there the
  // monsters answer, as they do for an item no list names.
  if (state?.wikiListed === true && call?.variant?.source !== GENERIC_SOURCE) return 'met';
  const attr = lower(cond.attr);
  const rows = typeof ctx?.monstersOf === 'function' ? listOf(ctx.monstersOf(call?.activity)) : [];
  if (attr === '' || rows.length === 0 || rows.some((row) => !Array.isArray(row?.attributes))) return 'unknown';
  const having = rows.filter((row) => row.attributes.some((value) => lower(value) === attr)).length;
  if (having === rows.length) return 'met';
  return having === 0 ? 'unmet' : 'unknown';
}

const altsOf = (cells) => listOf(cells).flatMap((cell) => listOf(cell?.parts).flatMap((part) => listOf(part?.tiers).flatMap((tier) => listOf(tier?.alts))));

// Where the setup is used. The wiki's own listing answers first. At a boss or a skill the zone of its row
// answers alone (D3 of the Wilderness plan): the column is curated and held to the wiki, while
// the weapon lists of nine bosses far from the Wilderness name a Wilderness weapon among others.
// A Slayer or monster activity has no zone of its own: there the call says whether its task is
// done in the Wilderness, else its weapon lists are read.
function location(cond, ctx, call, state) {
  const area = lower(cond.area);
  if (area !== 'wilderness') return 'unknown';
  if (state?.wikiListed === true) return 'met';
  if (['boss', 'skilling'].includes(call?.activity?.kind)) return call.wilderness === true ? 'met' : 'unmet';
  if (call?.wilderness === true) return 'met';
  // A setup whose own weapon lists hold a Wilderness weapon is written for the Wilderness.
  const rowsOf = ctx?.conditionIndex?.rowsOf;
  if (typeof rowsOf !== 'function') return 'unmet';
  const forArea = (id) => rowsOf(id).some((row) => row.condition.t === 'location' && lower(row.condition.area) === area);
  const slots = call?.variant?.gear?.slots;
  const weapons = [...altsOf(slots?.weapon), ...altsOf(slots?.twoHanded)];
  return weapons.some((alt) => listOf(alt?.ref?.itemIds).some(forArea)) ? 'met' : 'unmet';
}

// The answers of several conditions as one: the first of `order` that is among them.
const firstOf = (order, answers, none) => order.find((answer) => answers.includes(answer)) ?? none;

// cond: a Condition. ctx: the SetupContext. call: the SetupCall (the pair of context.js).
// state: what the slot walk knows at this moment,
//   { sets: { [setId]: setStatus result }, weapon: { id, row }|null, wikiListed: boolean }
//   wikiListed: the item stands in a wiki list of call.variant. For targetAttribute that
//   answers only on a table the wiki wrote for the activity itself, not on a variant with the
//   source 'wikiGeneric'.
// → 'met' | 'unmet' | 'unknown' (amendment 7.4). Unknown where the data cannot say: the Slayer
// section is missing, the bank is unknown, no weapon is picked yet, the monsters' attributes are
// not known or the activity names no monster. A text condition is never evaluated.
export function evaluateCondition(cond, ctx, call, state) {
  switch (cond?.t) {
    case 'onTask': return onTask(cond, call);
    case 'setComplete': return setComplete(cond, ctx, call, state);
    case 'withWeapon': return withWeapon(cond, ctx, state);
    case 'targetAttribute': return targetAttribute(cond, ctx, call, state);
    case 'location': return location(cond, ctx, call, state);
    case 'quest':
    case 'skill':
    case 'combat':
    case 'diary':
    case 'unlock': return evaluateReq(cond, reqContext(ctx, call)).status;
    case 'all': return firstOf(['unmet', 'unknown'], listOf(cond.of).map((part) => evaluateCondition(part, ctx, call, state)), 'met');
    case 'any': return firstOf(['met', 'unknown'], listOf(cond.of).map((part) => evaluateCondition(part, ctx, call, state)), 'unmet');
    case 'not': return { met: 'unmet', unmet: 'met', unknown: 'unknown' }[evaluateCondition(cond.of, ctx, call, state)];
    default: return 'unknown';
  }
}
