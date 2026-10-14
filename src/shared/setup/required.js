// Required and protective items of a Slayer task (amendment 11.5): the curated table
// slayer-required-items.json with its names turned into item ids.
//
// A row of the table says what a category of monsters asks of a setup: an item worn in a
// slot, every piece of a set, a weapon, or something to carry. An entry names what counts:
//   { item, version?, when?, except? }   an item: for a worn way and a weapon the name of an
//                                        equipment.json row, for an inventory way an item name
//                                        or an item page
//   { cls }                              any member of a class of consumables (inventory only)
//   { text, find }                       a reminder (inventory only): words, and no item
//
// The index holds lists of ids and stays in the main process.
//
// requiredFor() holds the table against one setup: which rows apply to the activity, what of
// each the account holds, whether a row decides its slot, and the one sentence it gives. It is
// the only place where a row is reported as missing or as a note (plan decision D30); the slot
// walk, the setup and the boss list read its answer and make no such reason of their own.

import { describeReq, evaluateReq } from '../requirements/evaluate.js';
import { setStatus } from './conditions.js';
import { reqContext } from './context.js';
import { reason } from './reasons.js';
import { ammoKindOf, isUsableWeapon, labelClass, weaponFacts } from './weapons.js';

const WORN_KINDS = ['head', 'neck', 'cape', 'shield', 'hands', 'feet'];
const WEAPON_CLASSES = ['melee', 'ranged', 'magic'];
// The strengths a row can have; each has its words in the reasons about a row.
const STRENGTHS = ['required', 'strong', 'recommended'];
// The source of a variant that is a table of the wiki's general Slayer setup (activity.js).
const GENERIC_SOURCE = 'wikiGeneric';
// The class of consumables whose members protect from dragonfire by themselves (amendment
// 10.4). Any other potion of a row with two ways protects in full only together with a shield.
const IMMUNITY_CLASS = 'superAntifire';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const distinct = (values) => [...new Set(values)];
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const altsOf = (cells) => listOf(cells).flatMap((cell) => listOf(cell?.parts).flatMap((part) => listOf(part?.tiers).flatMap((tier) => listOf(tier?.alts))));

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

// entry: an entry of the table. kind: the kind of way it stands in; anything but 'inventory'
// reads an item as an equipment name. → [itemId], each once; [] for a reminder, and for a name
// that is none.
//   worn or weapon: index.equipmentIdsOfName, which compares exactly. With a version the ids
//     of that version alone; without one every version of the name and every id the alias file
//     sends to one of them, so a recoloured Slayer helmet is a Slayer helmet.
//   inventory: every item of that name, else every item of the page of that name, without the
//     items its `except` names.
//   a class: every id of every member.
export function entryIds(entry, kind, { index, classIndex = null }) {
  if (!isObject(entry)) return [];
  if (isText(entry.cls)) return distinct(listOf(classIndex?.members(entry.cls)).flatMap((member) => member.ids));
  if (!isText(entry.item)) return [];

  if (kind === 'inventory') {
    const named = index.idsOfName(entry.item);
    const excepted = new Set(listOf(entry.except).filter(isText).flatMap((name) => index.idsOfName(name)));
    return (named.length > 0 ? named : index.idsOfPage(entry.item)).filter((id) => !excepted.has(id));
  }
  const ids = index.equipmentIdsOfName(entry.item);
  if (typeof entry.version === 'string') return ids.filter((id) => index.equipmentRow(id)?.version === entry.version);
  return distinct([...ids, ...ids.flatMap((id) => index.aliasesOf(id))]);
}

// What an entry is called in a sentence: an item by its name as the table writes it, with its
// version in brackets ("Bug lantern (Lit)"); a class and a reminder by their words.
function entryName(entry, classIndex) {
  if (isText(entry.text)) return entry.text.trim();
  if (isText(entry.cls)) return classIndex?.text(entry.cls) || entry.cls;
  return typeof entry.version === 'string' && entry.version !== '' ? `${entry.item} (${entry.version})` : entry.item;
}

// table: slayer-required-items.json, { rows }. index: the wiki item index. classIndex: the
// classes of consumables, conditionIndex: the condition table with its sets; either may be null.
// → RequiredIndex { rows: [ResolvedRow], problems: [string] }
// ResolvedRow { id, categories, monsters: [string]|null, bossTasks, place, against, strength,
//               exempt: Req|null, autoKill: string|null, ways: [ResolvedWay] }
// ResolvedWay, by the way of the table:
//   { kind: 'head'|'neck'|'cape'|'shield'|'hands'|'feet', anyOf: [ResolvedEntry] }
//   { kind: 'set', set, pieces: [{ slot, name, ids }] }      the pieces of the set, in its order
//   { kind: 'weapon', anyOf: [ResolvedEntry] }
//   { kind: 'weapon', byClass: { melee?: [ResolvedEntry], magic?: [ResolvedEntry],
//                                ranged?: { categories: [string], ammo: [ResolvedEntry] } } }
//   { kind: 'inventory', anyOf: [ResolvedEntry] }
// ResolvedEntry { name, ids: [itemId], version: string|null, when: Req|null, cls: classId|null,
//                 reminder: boolean }   in the order of the table; a reminder has no ids
// An entry that resolves to no item is left out and named in `problems`. A row one of whose
// ways is then left without an entry, or is no way, is dropped and named: it could lock
// nothing and would report an item as missing that no bank can hold. A table that is missing
// reads as a table without rows. What is answered is frozen, and no part of it is the table's.
export function buildRequiredIndex(table, { index, classIndex = null, conditionIndex = null }) {
  const problems = [];
  const rows = [];

  listOf(table?.rows).forEach((row, at) => {
    if (!isObject(row)) {
      problems.push(`row at position ${at + 1}: is not an object`);
      return;
    }
    const where = `row ${row.id ?? `at position ${at + 1}`}`;

    // → the entries of one list that resolve, or null when none is left.
    const entries = (list, kind) => {
      const kept = listOf(list).filter(isObject).flatMap((entry) => {
        const reminder = kind === 'inventory' && isText(entry.text);
        const ids = reminder ? [] : entryIds(entry, kind, { index, classIndex });
        const name = entryName(entry, classIndex);
        if (!reminder && ids.length === 0) {
          problems.push(`${where}: "${name}" resolves to no item`);
          return [];
        }
        return [{
          name,
          ids,
          version: typeof entry.version === 'string' ? entry.version : null,
          when: isObject(entry.when) ? structuredClone(entry.when) : null,
          cls: isText(entry.cls) ? entry.cls : null,
          reminder,
        }];
      });
      return kept.length > 0 ? kept : null;
    };

    // → the way with ids, or the words for why the row is dropped.
    const resolveWay = (way) => {
      const empty = `its ${way?.kind} way has no entry left`;
      if (!isObject(way)) return 'a way of it is not an object';
      if (WORN_KINDS.includes(way.kind) || way.kind === 'inventory') {
        const anyOf = entries(way.anyOf, way.kind);
        return anyOf ? { kind: way.kind, anyOf } : empty;
      }
      if (way.kind === 'set') {
        const set = isText(way.set) && Object.hasOwn(conditionIndex?.sets ?? {}, way.set) ? conditionIndex.sets[way.set] : null;
        // A piece that comes by combat class (the Void helm) counts in every form.
        const pieces = listOf(set?.pieces).map((piece) => ({
          slot: piece.slot,
          name: (Array.isArray(piece.names) ? piece.names : Object.values(piece.names ?? {}).flat())[0] ?? '',
          ids: [...(piece.ids ?? distinct(Object.values(piece.byClass ?? {}).flat()))],
        }));
        if (pieces.length === 0) return `the condition table has no set "${way.set}"`;
        return pieces.every((piece) => piece.ids.length > 0) ? { kind: 'set', set: way.set, pieces } : `a piece of the set "${way.set}" resolves to no item`;
      }
      if (way.kind !== 'weapon') return `"${way.kind}" is no kind of way`;

      if (way.anyOf !== undefined) {
        const anyOf = entries(way.anyOf, 'weapon');
        return anyOf ? { kind: 'weapon', anyOf } : empty;
      }
      const byClass = {};
      for (const cls of WEAPON_CLASSES.filter((each) => isObject(way.byClass) && way.byClass[each] !== undefined)) {
        const written = way.byClass[cls];
        const list = entries(cls === 'ranged' ? written?.ammo : written, 'weapon');
        if (!list) return empty;
        byClass[cls] = cls === 'ranged' ? { categories: listOf(written.categories).filter(isText), ammo: list } : list;
      }
      return Object.keys(byClass).length > 0 ? { kind: 'weapon', byClass } : empty;
    };

    const ways = listOf(row.ways).map(resolveWay);
    const dropped = ways.length === 0 ? 'it has no way' : ways.find((way) => typeof way === 'string');
    if (dropped !== undefined) {
      problems.push(`${where}: dropped, ${dropped}`);
      return;
    }

    rows.push({
      id: row.id,
      categories: listOf(row.categories).filter(isText),
      monsters: Array.isArray(row.monsters) ? row.monsters.filter(isText) : null,
      bossTasks: listOf(row.bossTasks).filter(isText),
      place: isText(row.place) ? row.place : null,
      against: isText(row.against) ? row.against : null,
      strength: row.strength,
      exempt: isObject(row.exempt) ? structuredClone(row.exempt) : null,
      autoKill: isText(row.autoKill) ? row.autoKill : null,
      ways,
    });
  });

  return deepFreeze({ rows, problems });
}

// The monster pages a row is limited to; null for a row that counts against every monster.
const limitOf = (row) => (listOf(row.monsters).length > 0 ? row.monsters : null);
// Whether an activity names a monster page among its monsters.
const namesPage = (activity, page) => listOf(activity?.monsters).some((monster) => (monster?.page ?? monster?.name) === page);

// The monster a row that is limited to monsters is known to be fought for; null when it is not
// known, and for a row without a limit. On a task that is the monster the user picked, when the
// row names it and it is a monster of the task: the task itself is about every monster of its
// category. A boss or one monster's strategy page is about the monsters it names.
function matchedMonster(row, activity, monster) {
  const limit = limitOf(row);
  if (limit === null) return null;
  if (activity?.kind === 'slayerTask') return isText(monster) && limit.includes(monster) && namesPage(activity, monster) ? monster : null;
  return limit.find((page) => namesPage(activity, page)) ?? null;
}

// row: a ResolvedRow. activity: the Activity the row applies to. monster: the monster page the
// user picked for a task, or null. conditional: the row is not known to count yet.
// → what a sentence names the row by ("Needed against …", "If you fight …").
//   conditional by its monsters: those monsters ("Dire gryphon or Shellbane gryphon");
//   conditional by its place: the category and the place ("Wyrms in the Karuulm Slayer Dungeon");
//   else the row's own wording, where it has one ("dragonfire"); else the monster it is fought
//   for, for a row limited to monsters; else the first of its categories the activity carries;
//   else, for a row matched by its boss task alone, its first category.
export function againstOf(row, { activity = null, monster = null, conditional = false } = {}) {
  const limit = limitOf(row);
  const matched = matchedMonster(row, activity, monster);
  const carried = listOf(activity?.categories).map(lower);
  const category = row.categories.find((each) => carried.includes(lower(each))) ?? row.categories[0] ?? row.bossTasks[0] ?? '';
  if (conditional && limit !== null && matched === null) return limit.join(' or ');
  if (conditional && row.place !== null) return `${category} in the ${row.place}`;
  return row.against ?? matched ?? category;
}

// What a row decides in a setup: the slot of a worn row and of the row with two ways, a set
// with the slots of its pieces, the weapon. One row decides each; an inventory row decides none.
function decidedBy(state) {
  if (state.kind === 'worn' || state.kind === 'twoWay') return [state.slot];
  if (state.kind === 'set') return ['set', ...state.row.ways[0].pieces.map((piece) => piece.slot)];
  return state.kind === 'weapon' ? ['weapon'] : [];
}

// ctx: the SetupContext, with `requiredIndex`. call: the SetupCall; call.variant is the variant
// the rows are held against, call.monster the monster page picked for a task, call.task the
// account's task with its location.
// → Required {
//     rows: [RowState],            every row that applies, in table order
//     worn: { [slot]: RowState },  the rows with one worn way, by their slot
//     set, weapon, twoWay: RowState|null,
//     inventory: [RowState],       the rows with one inventory way
//     missing: [Reason]            the `missing` of `rows`: the blockers of the setup
//   }
// A row applies when the activity carries one of its categories, or counts for one of its boss
// tasks, unless the account is known to meet its exemption. A row that cannot be judged yet is
// `conditional`: it is limited to monsters of which none is known to be fought, or to a place
// the task is not known to be in. Such a row decides nothing and misses nothing.
// One row decides a slot: of two that are not conditional, the first in table order is kept
// and the other left out of the answer (the validator reports such a table). `worn`, `set`,
// `weapon` and `twoWay` hold the row that is not conditional where there is one.
// RowState {
//   row,                         the ResolvedRow
//   kind: 'worn' | 'set' | 'weapon' | 'twoWay' | 'inventory',
//   slot,                        worn and twoWay: the slot; else null
//   against, conditional,
//   lock: boolean,               the row decides its slot or slots (plan D28, D13); never for a
//                                conditional row, a weapon row, an inventory row or an unknown bank
//   found: [Found],              what of the row the account can use, in the row's order (the
//                                pieces of a set, the shields of the row with two ways, the
//                                weapons a weapon row admits); [] for an inventory row
//   ids: [itemId],               the items that are the row: the entries that count for the
//                                account, the pieces of a set, the shields of the row with two
//                                ways, the weapons named for the class
//   complete: boolean|null,      a set: every piece is found; null for any other kind
//   weapon: { ids, categories, ammoIds, ammo: [Found]|null } | null
//                                a weapon row, for the combat class of the variant: the weapons
//                                by id; or the categories of weapons with the ammunition they
//                                must fire, and what of that ammunition is found
//   potion: { id, have, cls } | null       the row with two ways: the first found potion
//   state: 'immune' | 'shield' | 'potionOnly' | 'none' | null   the row with two ways
//   item: { id, have } | null    an inventory row: its first found entry
//   reminder: boolean,           the row is words alone: nothing is found or missing of it
//   held: boolean,               something of the row is in the bank and nothing of it can be used
//   missing: Reason|null,        MISSING_REQUIRED
//   note: Reason|null            REQUIRED_NOTE, where the row is not missing and is no reminder
// }
// With an unknown bank nothing is found, nothing locks and nothing is missing. The answer is
// the same in both modes, and the same for the same context and call.
export function requiredFor(ctx, call) {
  const { ownership, index, classIndex = null, conditionIndex = null } = ctx;
  const activity = call?.activity ?? null;
  const variant = call?.variant ?? null;
  const picked = call?.monster ?? null;
  const bankKnown = ownership?.bankKnown === true;
  const reqCtx = reqContext(ctx, call);
  const met = (req) => evaluateReq(req, reqCtx).status === 'met';

  const carried = listOf(activity?.categories).map(lower).filter((category) => category !== '');
  const taskNames = listOf(activity?.slayer?.taskNames).map(lower).filter((name) => name !== '');
  const location = lower(call?.task?.location);
  const generic = variant?.source === GENERIC_SOURCE;
  const cls = WEAPON_CLASSES.includes(variant?.combatClass) ? variant.combatClass : labelClass(variant);

  // Found (plan D29): a copy that is whole and not marked "I can't use this", of an entry
  // that counts for the account. An uncharged or a degraded copy is found.
  const usable = (found) => found !== null && !found.marked && found.cls !== 'broken';
  const counts = (entry) => entry.when === null || met(entry.when);
  const foundOf = (entry) => {
    if (!bankKnown || entry.reminder || !counts(entry)) return null;
    const found = ownership.find({ itemIds: entry.ids });
    return usable(found) ? found : null;
  };
  // The found entries of a list, each copy once, in the order of the list.
  const foundAmong = (entries) => {
    const found = [];
    for (const each of entries.map(foundOf)) {
      if (each !== null && !found.some((other) => other.ownedId === each.ownedId)) found.push(each);
    }
    return found;
  };
  const idsOf = (entries) => distinct(entries.flatMap((entry) => entry.ids));
  const isHeld = (ids) => bankKnown && ids.some((id) => ownership.qty(id) > 0);
  // The first entry of a list of things to carry that is found: a class by its first found member.
  const carriedOf = (entries) => {
    if (!bankKnown) return null;
    for (const entry of entries) {
      if (entry.cls !== null) {
        const member = classIndex?.firstFound(entry.cls, ownership) ?? null;
        if (member !== null) return { id: member.id, have: member.have, cls: entry.cls };
      } else {
        const found = foundOf(entry);
        if (found !== null) return { id: found.ownedId, have: ownership.total(entry.ids), cls: null };
      }
    }
    return null;
  };
  // Where a row decides (plan D28): a required row on every table; any other on a general
  // table, and on a table of the wiki's own whose lists for the slots name no item of the row.
  // Where they name one, the wiki has ranked the protection itself.
  const listsName = (slots, ids) => slots.some((slot) => altsOf(variant?.gear?.slots?.[slot]).some((alt) => listOf(alt?.ref?.itemIds).some((id) => ids.includes(id))));
  const decides = (row, slots, ids) => row.strength === 'required' || generic || !listsName(slots, ids);

  function stateOf(row) {
    const byMonsters = limitOf(row) !== null && matchedMonster(row, activity, picked) === null;
    const byPlace = row.place !== null && !location.includes(lower(row.place));
    const conditional = byMonsters || byPlace;
    const against = againstOf(row, { activity, monster: picked, conditional });
    const state = {
      row,
      kind: 'inventory',
      slot: null,
      against,
      conditional,
      lock: false,
      found: [],
      ids: [],
      complete: null,
      weapon: null,
      potion: null,
      state: null,
      item: null,
      reminder: false,
      held: false,
      missing: null,
      note: null,
    };
    // The one reason of the row: missing where the bank is known to hold nothing of a row that
    // counts, else what the row asks for. names: its entries as a sentence lists them. potions:
    // for the row with two ways, the potion that meets it alone and the one that protects in
    // full only together with a shield, each as the sentence names it.
    const worded = (names, nothingFound, all = false, potions = {}) => {
      const said = { against, anyOf: names, strength: row.strength, ...(all ? { all: true } : {}), ...potions };
      if (!conditional && bankKnown && nothingFound) {
        const unless = row.exempt === null ? {} : { unless: describeReq(row.exempt) };
        state.missing = reason('MISSING_REQUIRED', { ...said, ...unless, ...(state.held && !all ? { held: true } : {}) });
      } else {
        state.note = reason('REQUIRED_NOTE', { ...said, conditional });
      }
      return state;
    };
    const [way] = row.ways;
    const namesOf = (entries) => entries.filter((entry) => !entry.reminder).map((entry) => entry.name);

    if (row.ways.length === 2) {
      // A shield or a potion (plan D13). A potion that gives immunity meets the row by itself;
      // else a found shield is worn, and a potion without one protects in part.
      const shields = row.ways.find((each) => WORN_KINDS.includes(each.kind));
      const potions = row.ways.find((each) => each.kind === 'inventory');
      if (!shields || !potions) return null;
      const all = [...shields.anyOf, ...potions.anyOf];
      Object.assign(state, {
        kind: 'twoWay',
        slot: shields.kind,
        found: foundAmong(shields.anyOf),
        ids: idsOf(shields.anyOf.filter(counts)),
        potion: carriedOf(potions.anyOf),
      });
      if (bankKnown) state.state = state.potion?.cls === IMMUNITY_CLASS ? 'immune' : state.found.length > 0 ? 'shield' : state.potion !== null ? 'potionOnly' : 'none';
      state.lock = !conditional && state.state === 'shield';
      state.held = state.state === 'none' && isHeld(idsOf(all));
      // The sentence names the shields, then the potion that meets the row alone, and the one that
      // needs a shield as such: "…, or dragonfire immunity (an antifire potion only together with
      // one of these shields)". A row without a potion of immunity names every entry alike.
      const immunity = potions.anyOf.filter((entry) => entry.cls === IMMUNITY_CLASS);
      const partial = potions.anyOf.filter((entry) => entry.cls !== IMMUNITY_CLASS);
      if (immunity.length === 0) return worded(namesOf(all), state.state === 'none');
      return worded(namesOf(shields.anyOf), state.state === 'none', false, {
        immunity: namesOf(immunity),
        ...(partial.length > 0 ? { withShield: namesOf(partial) } : {}),
      });
    }

    if (WORN_KINDS.includes(way.kind)) {
      const ids = idsOf(way.anyOf);
      Object.assign(state, { kind: 'worn', slot: way.kind, found: foundAmong(way.anyOf), ids: idsOf(way.anyOf.filter(counts)) });
      state.lock = !conditional && state.found.length > 0 && decides(row, [way.kind], ids);
      state.held = state.found.length === 0 && isHeld(ids);
      return worded(namesOf(way.anyOf), state.found.length === 0);
    }

    if (way.kind === 'set') {
      // The set as the slot walk judges it, so that the two cannot disagree on whether it is whole.
      const set = Object.hasOwn(conditionIndex?.sets ?? {}, way.set)
        ? conditionIndex.sets[way.set]
        : { pieces: way.pieces.map((piece) => ({ slot: piece.slot, names: [piece.name], ids: piece.ids })) };
      const status = setStatus(set, ownership, variant?.combatClass ?? null);
      const ids = distinct(way.pieces.flatMap((piece) => piece.ids));
      const slots = way.pieces.map((piece) => piece.slot);
      Object.assign(state, { kind: 'set', ids });
      if (bankKnown) Object.assign(state, { found: slots.map((slot) => status.bySlot[slot]).filter(Boolean), complete: status.complete === true });
      state.lock = !conditional && state.complete === true && decides(row, slots, ids);
      state.held = state.found.length === 0 && isHeld(ids);
      return worded(way.pieces.map((piece) => piece.name), state.complete !== true, true);
    }

    if (way.kind === 'weapon') {
      // What the row asks of the combat class of the variant; of every class where the variant
      // names none, or one the row has no part for: only these weapons harm the monster.
      const ofClass = cls !== null && way.byClass?.[cls] !== undefined ? [cls] : WEAPON_CLASSES.filter((each) => way.byClass?.[each] !== undefined);
      const parts = way.anyOf ? [] : ofClass;
      const named = way.anyOf ?? parts.filter((each) => each !== 'ranged').flatMap((each) => way.byClass[each]);
      const ranged = parts.includes('ranged') ? way.byClass.ranged : null;
      const ammo = ranged === null ? null : foundAmong(ranged.ammo);
      // A bow or a crossbow counts when ammunition of the row that it fires is found.
      const kinds = new Set(listOf(ammo).map((found) => ammoKindOf(index.equipmentFor(found.ownedId))));
      const fired = new Map();
      for (const id of ranged !== null && kinds.size > 0 ? ownership.inSlot('weapon') : []) {
        const worn = index.equipmentFor(id);
        if (fired.has(worn) || !ranged.categories.includes(worn.category) || !isUsableWeapon(worn) || !kinds.has(weaponFacts(worn).takes)) continue;
        const found = ownership.find({ itemIds: [id] });
        if (usable(found)) fired.set(worn, found);
      }
      const found = [...foundAmong(named), ...fired.values()];
      Object.assign(state, {
        kind: 'weapon',
        found: found.filter((each, at) => found.findIndex((other) => other.ownedId === each.ownedId) === at),
        ids: idsOf(named.filter(counts)),
        weapon: {
          ids: named.length > 0 ? idsOf(named) : null,
          categories: ranged === null ? null : [...ranged.categories],
          ammoIds: ranged === null ? null : idsOf(ranged.ammo),
          ammo,
        },
      });
      state.held = state.found.length === 0 && isHeld([...idsOf(named), ...(ranged === null ? [] : idsOf(ranged.ammo))]);
      // A sentence names the weapons of the class, and for ranged the ammunition.
      const names = way.anyOf ? namesOf(way.anyOf) : parts.flatMap((each) => namesOf(each === 'ranged' ? ranged.ammo : way.byClass[each]));
      return worded(names, state.found.length === 0);
    }

    // Something to carry. A reminder is words: the app looks for nothing and reports nothing.
    const reminder = way.anyOf.every((entry) => entry.reminder);
    const item = reminder ? null : carriedOf(way.anyOf);
    Object.assign(state, { ids: idsOf(way.anyOf), reminder, item: item === null ? null : { id: item.id, have: item.have } });
    if (reminder) return state;
    state.held = item === null && isHeld(state.ids);
    return worded(namesOf(way.anyOf), item === null);
  }

  const rows = [];
  const decided = new Set();
  for (const row of listOf(ctx.requiredIndex?.rows)) {
    const applies = row.categories.some((category) => carried.includes(lower(category))) || row.bossTasks.some((task) => taskNames.includes(lower(task)));
    // A row whose strength has no words cannot be said, and a row the account is exempt from asks nothing.
    if (!applies || !STRENGTHS.includes(row.strength) || (row.exempt !== null && met(row.exempt))) continue;
    const state = stateOf(row);
    if (state === null) continue;
    if (!state.conditional) {
      const slots = decidedBy(state);
      if (slots.some((slot) => decided.has(slot))) continue;
      slots.forEach((slot) => decided.add(slot));
    }
    rows.push(state);
  }

  // Of several rows of a kind, the one that is not conditional: it is the one that acts.
  const acting = (states) => states.find((state) => !state.conditional) ?? states[0] ?? null;
  const ofKind = (kind) => rows.filter((state) => state.kind === kind);
  const worn = {};
  for (const [slot, states] of Map.groupBy(ofKind('worn'), (state) => state.slot)) worn[slot] = acting(states);
  return {
    rows,
    worn,
    set: acting(ofKind('set')),
    weapon: acting(ofKind('weapon')),
    twoWay: acting(ofKind('twoWay')),
    inventory: ofKind('inventory'),
    missing: rows.map((state) => state.missing).filter((missing) => missing !== null),
  };
}
