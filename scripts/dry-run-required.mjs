// The check of required items of the dry run (scripts/dry-run.mjs; 3a plan, task 11 rule 5):
// what a setup shows, held against the table slayer-required-items.json by a reading of this
// script's own. It turns the names of the table into ids by its own lookups, reads the bank,
// the quests and the diaries from the sections the account was fed, and works out from the id
// of an activity which rows apply to it. The app's reading of the table (requiredFor,
// buildRequiredIndex) and its item indexes are asked for nothing here: a mistake in them would
// otherwise be checked against itself. So this module imports one thing of the app: the reader
// of an account's sections.

import { sectionValue } from '../src/shared/account.js';

const isObject = (value) => value !== null && typeof value === 'object';
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
const distinct = (values) => [...new Set(values)];

const SLAYER_PREFIX = 'slayer:';
const BOSS_PREFIX = 'boss:';
const UNKNOWN_TASK = `${SLAYER_PREFIX}unknown`;
const ITEM_SECTIONS = ['bank', 'inventory', 'equipment', 'storage'];
const WORN_WAYS = ['head', 'neck', 'cape', 'shield', 'hands', 'feet'];
// The value of the monster data that is no category a task leads to (3a plan, D32).
const NO_CATEGORY = 'bosses';
// The two classes of potions the row with two ways names (amendment 10.4): a member of the
// first protects from dragonfire by itself, a member of the second only behind a shield.
const IMMUNITY_CLASS = 'superAntifire';
const SHIELDED_CLASS = 'antifire';
// The words of a label that name a combat class.
const CLASS_WORDS = new Map([['melee', 'melee'], ['ranged', 'ranged'], ['range', 'ranged'], ['magic', 'magic'], ['mage', 'magic']]);
// The most hops of the alias file that are followed from one id.
const ALIAS_HOPS = 5;
// The name of a Slayer helmet in any of its looks ("Hydra slayer helmet"), and of an imbued one.
const SLAYER_HELMET = /slayer helmet(?: \(i\))?$/i;
const IMBUED_HELMET = /slayer helmet \(i\)$/i;
// The weapons of the categories Bow and Crossbow that fire neither arrows nor bolts from the
// ammunition slot (amendment 8.6): the bows that make their own arrows, the ballistas, the
// atlatl and Karil's crossbow.
const NO_ROW_AMMO = /^(?:bow of faerdhinen|crystal bow|craw's bow|webweaver bow|karil's crossbow)|ballista|atlatl/;

function push(map, key, value) {
  if (map.has(key)) map.get(key).push(value);
  else map.set(key, [value]);
}

// What a bow or a crossbow fires of the ammunition a row can name, and what a piece of
// ammunition is: 'arrow', 'bolt' or null.
function firedBy(weapon) {
  if (NO_ROW_AMMO.test(lower(weapon?.name))) return null;
  return weapon?.category === 'Bow' ? 'arrow' : weapon?.category === 'Crossbow' ? 'bolt' : null;
}
const ammoKind = (ammo) => ['bolt', 'arrow'].find((kind) => lower(ammo?.name).includes(kind)) ?? null;

// The combat class the view states for a variant: the one class a whole word of its labels
// names; null when they name none, or more than one.
function statedClass(summary) {
  const words = [summary?.tabLabel, summary?.style, summary?.label].filter(isText).flatMap((label) => label.toLowerCase().match(/[a-z]+/g) ?? []);
  const classes = distinct(words.filter((word) => CLASS_WORDS.has(word)).map((word) => CLASS_WORDS.get(word)));
  return classes.length === 1 ? classes[0] : null;
}

// How an area of the Achievement Diaries is compared: the wiki writes "Kourend and Kebos Diary"
// where the game says "Kourend & Kebos".
export const diaryKey = (area) => lower(area).replace(/&/g, ' and ').replace(/\s+/g, ' ').replace(/ diary$/, '');

// The gate sets of the sets table (equipment-sets.json), each as the table writes it: the sets a
// row of required items asks for. null without the table.
function gateSetsOf(equipmentSets) {
  if (!isObject(equipmentSets?.sets)) return null;
  return Object.fromEntries(Object.entries(equipmentSets.sets).filter(([, set]) => isObject(set) && set.kind === 'gate'));
}

// tables: the curated tables. values: the values of the datasets, by name.
// → what requiredCheck() reads, and nothing the engines have built:
//   { table, classes, sets, bossKeys, equipment, aliases, itemRows, monsterRows }
//   table: slayer-required-items.json. classes: consumable-classes.json. sets: the gate sets of
//   equipment-sets.json. bossKeys: the boss table. equipment, aliases: the two files of the
//   equipment data. itemRows: the rows of the item index. monsterRows: [MonsterRow].
export function requiredCheckData(tables, values) {
  return {
    table: tables?.slayerRequiredItems ?? null,
    classes: tables?.consumableClasses ?? null,
    sets: gateSetsOf(tables?.equipmentSets),
    bossKeys: tables?.bossKeys ?? null,
    equipment: values?.equipment ?? null,
    aliases: values?.aliases ?? null,
    itemRows: values?.['item-index']?.rows ?? null,
    monsterRows: values?.monsters?.rows ?? null,
  };
}

// What the check looks things up in: the equipment rows by exact name and by id, the alias
// file, the item rows by name and by page, the classes of consumables by their member pages,
// the monster rows, the boss table by key, and the rows of the table read into ids.
function buildLookups(data) {
  const gearById = new Map();
  const gearByName = new Map();
  for (const row of listOf(data.equipment)) {
    if (!isObject(row) || !Number.isInteger(row.id) || !isText(row.name) || gearById.has(row.id)) continue;
    gearById.set(row.id, row);
    push(gearByName, row.name, row);
  }

  // The alias file sends a recoloured or ornamented copy to the item it is.
  const baseOf = new Map();
  const sentTo = new Map();
  for (const [key, base] of Object.entries(isObject(data.aliases) ? data.aliases : {})) {
    const id = Number(key);
    if (!Number.isInteger(id) || !Number.isInteger(base) || id === base) continue;
    baseOf.set(id, base);
    push(sentTo, base, id);
  }
  // Every id the alias file sends to this one, also by way of another.
  const aliasesOf = (id) => {
    const found = new Set();
    let level = [id];
    for (let hop = 0; hop < ALIAS_HOPS && level.length > 0; hop += 1) {
      level = distinct(level.flatMap((base) => sentTo.get(base) ?? [])).filter((alias) => alias !== id && !found.has(alias));
      level.forEach((alias) => found.add(alias));
    }
    return [...found];
  };
  // The equipment row an id is worn as: its own, else that of the item the alias file sends it to.
  const gearOf = (id) => {
    let current = id;
    for (let hop = 0; hop < ALIAS_HOPS && !gearById.has(current) && baseOf.has(current); hop += 1) current = baseOf.get(current);
    return gearById.get(current) ?? null;
  };

  const itemsByName = new Map();
  const itemsByPage = new Map();
  for (const row of listOf(data.itemRows)) {
    if (!isObject(row) || !Array.isArray(row.ids)) continue;
    for (const id of row.ids) {
      if (isText(row.name)) push(itemsByName, lower(row.name), id);
      if (isText(row.page)) push(itemsByPage, lower(row.page), id);
    }
  }
  const itemsNamed = (name) => distinct(itemsByName.get(lower(name)) ?? []);
  const itemsOfPage = (page) => distinct(itemsByPage.get(lower(page)) ?? []);

  // A class of consumables: its words, and per member the ids of each of its item pages.
  const classes = new Map();
  for (const entry of listOf(data.classes?.classes)) {
    if (!isObject(entry) || !isText(entry.id) || classes.has(entry.id)) continue;
    const members = listOf(entry.members).filter(isObject)
      .map((member) => ({ all: member.all === true, pages: listOf(member.pages).filter(isText).map(itemsOfPage) }))
      .filter((member) => member.pages.length > 0);
    classes.set(entry.id, { text: isText(entry.text) ? entry.text : entry.id, members });
  }

  // → the ids of one entry of the table.
  //   a worn item and a weapon: the equipment rows of exactly that name; of the named version
  //     alone where one is named, else with the ids the alias file sends to them;
  //   something to carry: the item rows of that name, else of that page, without the items its
  //     `except` names;
  //   a class: every item of the pages of its members.
  function idsOf(entry, kind) {
    if (isText(entry.cls)) return distinct(listOf(classes.get(entry.cls)?.members).flatMap((member) => member.pages.flat()));
    if (!isText(entry.item)) return [];
    if (kind === 'inventory') {
      const named = itemsNamed(entry.item);
      const excepted = new Set(listOf(entry.except).filter(isText).flatMap(itemsNamed));
      return (named.length > 0 ? named : itemsOfPage(entry.item)).filter((id) => !excepted.has(id));
    }
    const rows = gearByName.get(entry.item) ?? [];
    if (typeof entry.version === 'string') return rows.filter((row) => row.version === entry.version).map((row) => row.id);
    const ids = rows.map((row) => row.id);
    return distinct([...ids, ...ids.flatMap(aliasesOf)]);
  }

  // The entries of one list of the table. name: what a sentence calls the entry (3a plan 5.2);
  // null for a reminder, which no sentence names.
  const entriesOf = (list, kind) => listOf(list).filter(isObject).map((entry) => {
    const version = typeof entry.version === 'string' && entry.version !== '' ? ` (${entry.version})` : '';
    const name = isText(entry.cls) ? classes.get(entry.cls)?.text ?? entry.cls : isText(entry.item) ? `${entry.item}${version}` : null;
    return { name, ids: idsOf(entry, kind), when: isObject(entry.when) ? entry.when : null, cls: isText(entry.cls) ? entry.cls : null };
  });

  // One row of the table as the check reads it.
  // → { id, row, kind: 'worn'|'set'|'weapon'|'twoWay'|'inventory'|null,
  //     slots: [slot],     the slots a REQUIRED of the row can stand on
  //     names: [string],   every name a sentence can call an entry of the row by
  //     entries,           worn: the items of the slot; twoWay: the shields; inventory: what to carry
  //     potions,           twoWay: the classes of its inventory way
  //     pieces,            set: [{ slot, name, ids }]
  //     anyOf, byClass }   weapon: the weapons for every class, or { melee, magic, ranged: { categories, ammo } }
  //   kind null: a row the check cannot read; it is reported where it applies.
  function readRow(row) {
    const ways = listOf(row.ways).filter(isObject);
    const [way] = ways;
    const read = { id: row.id, row, kind: null, slots: [], names: [], entries: [], potions: [], pieces: [], anyOf: null, byClass: null };
    const namesOf = (...lists) => distinct(lists.flat().map((entry) => entry.name).filter(isText));

    if (ways.length === 2) {
      const shield = ways.find((each) => WORN_WAYS.includes(each.kind));
      const carried = ways.find((each) => each.kind === 'inventory');
      if (!shield || !carried) return read;
      const entries = entriesOf(shield.anyOf, shield.kind);
      const potions = entriesOf(carried.anyOf, 'inventory');
      return { ...read, kind: 'twoWay', slots: [shield.kind], entries, potions, names: namesOf(entries, potions) };
    }
    if (ways.length !== 1) return read;
    if (WORN_WAYS.includes(way.kind)) {
      const entries = entriesOf(way.anyOf, way.kind);
      return { ...read, kind: 'worn', slots: [way.kind], entries, names: namesOf(entries) };
    }
    if (way.kind === 'inventory') {
      const entries = entriesOf(way.anyOf, 'inventory');
      return { ...read, kind: 'inventory', entries, names: namesOf(entries) };
    }
    if (way.kind === 'set') {
      // A piece is named by the first of its names, and any of them is that piece.
      const pieces = listOf(data.sets?.[way.set]?.pieces).filter(isObject).map((piece) => {
        const names = listOf(piece.anyOf ?? Object.values(piece.byClass ?? {}).flat()).filter(isText);
        return { slot: piece.slot, name: names[0] ?? '', ids: distinct(names.flatMap((item) => idsOf({ item }, piece.slot))) };
      });
      return { ...read, kind: 'set', slots: pieces.map((piece) => piece.slot), pieces, names: namesOf(pieces) };
    }
    if (way.kind !== 'weapon') return read;
    const slots = ['weapon', 'ammo'];
    if (way.anyOf !== undefined) {
      const anyOf = entriesOf(way.anyOf, 'weapon');
      return { ...read, kind: 'weapon', slots, anyOf, names: namesOf(anyOf) };
    }
    const ranged = isObject(way.byClass?.ranged) ? { categories: listOf(way.byClass.ranged.categories).filter(isText), ammo: entriesOf(way.byClass.ranged.ammo, 'weapon') } : null;
    const byClass = { melee: entriesOf(way.byClass?.melee, 'weapon'), magic: entriesOf(way.byClass?.magic, 'weapon'), ranged };
    return { ...read, kind: 'weapon', slots, byClass, names: namesOf(byClass.melee, byClass.magic, ranged?.ammo ?? []) };
  }

  const monsters = listOf(data.monsterRows).filter((row) => isObject(row) && isText(row.page));
  const carries = (row, category) => listOf(row.categories).some((own) => lower(own) === category);

  return {
    rows: listOf(data.table?.rows).filter(isObject).map(readRow),
    // What each activity asked about is to the rows; see subjectOf().
    subjects: new Map(),
    gearOf,
    // The ids of the members of a class that the ids given hold: a member of several pages
    // (two potions that are used together) only when each of them is held.
    membersHeld(classId, held) {
      const has = (ids) => ids.some((id) => held.has(id));
      return distinct(listOf(classes.get(classId)?.members)
        .filter((member) => (member.all ? member.pages.every(has) : member.pages.some(has)))
        .flatMap((member) => member.pages.flat()));
    },
    boss: (key) => listOf(data.bossKeys?.rows).find((row) => isObject(row) && row.key === key) ?? null,
    monstersOfPage: (page) => monsters.filter((row) => row.page === page),
    monstersOfCategory: (category) => monsters.filter((row) => carries(row, lower(category))),
    // The rows the boss table names for a boss: a page, or some versions of it.
    monstersNamed: (named) => monsters.filter((row) => listOf(named).some((entry) => isObject(entry) && entry.page === row.page && (!Array.isArray(entry.subs) || entry.subs.includes(row.sub)))),
    // The Slayer categories a list of monster rows carries, in lower case.
    categoriesOf: (rows) => distinct(rows.flatMap((row) => listOf(row.categories)).map(lower)).filter((category) => category !== '' && category !== NO_CATEGORY),
  };
}

const lookups = new WeakMap();

// The lookups of one `data`, built on first use: the check runs over thousands of setups.
function lookupsOf(data) {
  if (!lookups.has(data)) lookups.set(data, buildLookups(data));
  return lookups.get(data);
}

// What an activity is to the rows of the table: the categories it counts for, the boss-task
// names it carries and the monster pages it names, all read from its id and its title, the
// boss table and the monster rows.
//   slayer:<category>  that category, and the monster pages of its rows
//   boss:<key>         the boss-task name of the boss, and the monster rows the table names for it
//   monster:<slug>     the rows of the monster page of its title; where that page carries no
//                      category, the page is named after one, and the rows are that category's
// → { categories: [lower-case category], taskNames: [lower-case name], pages: [monster page] }
// Worked out once per activity and kept with the lookups.
function subjectOf(activity, look) {
  const key = JSON.stringify([activity?.id ?? null, activity?.title ?? null]);
  if (!look.subjects.has(key)) look.subjects.set(key, readSubject(activity, look));
  return look.subjects.get(key);
}

function readSubject(activity, look) {
  const none = { categories: [], taskNames: [], pages: [] };
  const id = activity?.id;
  if (!isText(id) || id === UNKNOWN_TASK) return none;
  const pagesOf = (rows) => distinct(rows.map((row) => row.page));

  if (id.startsWith(SLAYER_PREFIX)) {
    const category = id.slice(SLAYER_PREFIX.length);
    return { categories: [category], taskNames: [], pages: pagesOf(look.monstersOfCategory(category)) };
  }
  if (id.startsWith(BOSS_PREFIX)) {
    const boss = look.boss(id.slice(BOSS_PREFIX.length));
    if (boss === null) return none;
    const rows = look.monstersNamed(boss.monsters);
    return { categories: look.categoriesOf(rows), taskNames: isText(boss.slayerTaskName) ? [lower(boss.slayerTaskName)] : [], pages: pagesOf(rows) };
  }
  const ofPage = look.monstersOfPage(activity.title);
  const rows = look.categoriesOf(ofPage).length > 0 ? ofPage : look.monstersOfCategory(activity.title);
  return { categories: look.categoriesOf(rows), taskNames: [], pages: pagesOf(rows) };
}

const fedTo = new WeakMap();

// What an account was fed, read from its sections: the ids it holds in any container, without
// the items marked "I can't use this"; its quests; its diaries; where its task is.
function accountFacts(account) {
  if (isObject(account) && fedTo.has(account)) return fedTo.get(account);
  const marked = new Set(listOf(account?.manual?.unusable));
  const held = new Set();
  for (const name of ITEM_SECTIONS) {
    for (const item of listOf(sectionValue(account, name)?.items)) {
      if (Number.isInteger(item?.id) && item.qty > 0 && !marked.has(item.id)) held.add(item.id);
    }
  }
  const quests = sectionValue(account, 'quests');
  const diaries = sectionValue(account, 'diaries');
  const facts = {
    held,
    quests: isObject(quests) ? quests : {},
    diaries: isObject(diaries) ? diaries : {},
    location: lower(sectionValue(account, 'slayer')?.location),
  };
  if (isObject(account)) fedTo.set(account, facts);
  return facts;
}

// Whether the account is known to meet a requirement of the table: a quest it has finished (or
// begun, where that is asked), a diary tier it has done. What the sections do not say is not met.
function knownMet(req, facts) {
  if (req?.t === 'quest') {
    const state = Object.entries(facts.quests).find(([name]) => lower(name) === lower(req.quest))?.[1];
    return state === 'FINISHED' || (req.state === 'started' && state === 'IN_PROGRESS');
  }
  if (req?.t === 'diary') {
    const tiers = Object.entries(facts.diaries).find(([area]) => diaryKey(area) === diaryKey(req.area))?.[1];
    return isObject(tiers) && tiers[lower(req.tier)] === true;
  }
  return false;
}

// view: a SetupView of the engines. run: the run of the Slayer pass the setup was built in (its
// `monster` is the monster picked); null for a setup of the boss pass. account: the account the
// engines were handed. data: from requiredCheckData().
// → { applied, missing, notJudged, notReported, problems: [string] }
//   applied: the rows of the table that apply to the activity, by one of its categories or by
//     its boss task, without those the account is known to be exempt from.
//   missing: those of them the setup reports as missing.
//   notJudged: the weapon rows that were passed, because the labels of the variant name no one
//     combat class the row has a part for.
//   notReported: the rows that show anything but what is written below; `problems` has a line
//     for each fault of such a row, beginning "row <id>: ".
// A setup without a result, and one built for an unknown bank, has no row to judge.
//
// A reason is "of a row" when its `anyOf` holds the name of an entry of the row; a REQUIRED is
// of a row when it stands on a slot of the row. What a row must show:
//   exempt (the diaries fed meet its `exempt`): no reason of the row, and no line.
//   not known to count (limited to monsters of which the run picked none and the activity names
//     none, or to a place the location of the task does not hold): no REQUIRED and no
//     MISSING_REQUIRED of the row.
//   worn: an entry counts when one of its ids is in the bank and its `when` is met. None counts:
//     a MISSING_REQUIRED of the row, and no REQUIRED on the slot. One counts: the slot holds an
//     id of a counted entry with REQUIRED; or, for a row that is not `required` on a table of
//     the wiki's own, the slot has no REQUIRED and, where its pick is no item of the row, a
//     REQUIRED_NOTE of the row stands among the notes. Where a counted entry in the bank is a Slayer
//     helmet, in any look, a slot with REQUIRED holds one, and an imbued one where one is in the bank,
//     on and off a task.
//   set: every piece in the bank: each slot holds its piece with REQUIRED, or the rule of the
//     wiki's own table as for a worn row; else a MISSING_REQUIRED of the row.
//   weapon, by the stated class of the variant. Melee, magic and a row for every class: an
//     entry in the bank: the weapon is one of them. Ranged: a bow or crossbow of the row's
//     categories in the bank with ammunition of the row that it fires: the weapon is of those
//     categories and the ammunition is the row's. Else a MISSING_REQUIRED of the row.
//   two ways (a shield or a potion against dragonfire), the first that holds: a potion of
//     immunity in the bank: a line that shows one, no INV_NEEDS_SHIELD, no blocker. A shield of
//     the row: the shield slot holds one with REQUIRED, and no line has INV_NEEDS_SHIELD. An
//     antifire potion: a line with INV_NEEDS_SHIELD, no blocker. Nothing: a MISSING_REQUIRED.
//   to carry: a reminder: one line without a status. An item in the bank: one line that says
//     `owned`; none: one line that says `missing`, and a MISSING_REQUIRED of the row.
// Where a setup picks nothing (Recommended, an example loadout), what is said of the slots
// does not hold; a worn, set or weapon row that counts then has its REQUIRED_NOTE.
// How this check reads the rows of the table for one setup: the lookups, what the account was fed,
// and which rows apply to the activity, which of them the account is known to be exempt from and
// which are known to count where the setup is shown. One reading for requiredCheck() and for
// requiredSlotItems().
function readingOf({ view, run, account, data }) {
  const look = lookupsOf(data);
  const subject = subjectOf(view?.activity, look);
  const facts = accountFacts(account);
  // The place of the account's task counts for a setup that is shown for that task, and not for one
  // that is for a task the account is not known to be on (`ownTask`).
  const context = view?.result?.context;
  const location = context?.onTask === true && context.ownTask === undefined ? facts.location : '';

  const applies = (row) => listOf(row.row.categories).some((category) => subject.categories.includes(lower(category)))
    || listOf(row.row.bossTasks).some((task) => subject.taskNames.includes(lower(task)));
  const exempt = (row) => isObject(row.row.exempt) && knownMet(row.row.exempt, facts);
  // Whether a monster the row is limited to is known to be fought: on a task the one the run
  // picked, on a boss's or a monster's own page one that the page is about.
  function fights(row) {
    const limit = listOf(row.row.monsters).filter(isText);
    if (limit.length === 0) return true;
    if (view?.activity?.kind === 'slayerTask') return isText(run?.monster) && limit.includes(run.monster) && subject.pages.includes(run.monster);
    return limit.some((page) => subject.pages.includes(page));
  }
  const counts = (row) => fights(row) && (!isText(row.row.place) || location.includes(lower(row.row.place)));
  return { look, facts, applies, exempt, counts, met: (req) => req === null || knownMet(req, facts) };
}

// view, run, account, data: as requiredCheck() takes them. slot: a worn slot.
// → [itemId]: what the account holds of the entries of the rows of the table that decide the slot
// for this setup (rows that apply, that the account is not known to be exempt from and that are
// known to count here: a worn row of the slot, the shields of a row with two ways, the piece of a
// set), each once, of the entries whose `when` is known to be met; null where no row decides the
// slot. The Wilderness check of the dry run (scripts/dry-run-wilderness.mjs) reads by it which
// items a locked slot could wear instead (the Wilderness plan's D26).
export function requiredSlotItems({ view, run = null, account, data }, slot) {
  const { look, facts, applies, exempt, counts, met } = readingOf({ view, run, account, data });
  const deciding = look.rows.filter((row) => applies(row) && !exempt(row) && counts(row) && row.slots.includes(slot) && ['worn', 'twoWay', 'set'].includes(row.kind));
  if (deciding.length === 0) return null;
  const ids = deciding.flatMap((row) => (row.kind === 'set'
    ? row.pieces.filter((piece) => piece.slot === slot).flatMap((piece) => piece.ids)
    : row.entries.filter((entry) => met(entry.when)).flatMap((entry) => entry.ids)));
  return distinct(ids.filter((id) => facts.held.has(id)));
}

export function requiredCheck({ view, run = null, account, data }) {
  const tally = { applied: 0, missing: 0, notJudged: 0, notReported: 0, problems: [] };
  const result = view?.result;
  if (!isObject(result) || result.context?.bankKnown !== true) return tally;

  const { look, facts, applies, exempt, counts, met } = readingOf({ view, run, account, data });
  const summary = listOf(view.variants).find((variant) => variant?.id === result.variantId) ?? null;
  const picked = result.mode === 'bank' && summary?.kind === 'table';
  // A table the wiki wrote for the activity has ranked a protection itself (3a plan, D28).
  const wikiRanks = (row) => row.row.strength !== 'required' && summary?.source === 'wiki';
  const stated = statedClass(summary);

  const inBank = (ids) => ids.some((id) => facts.held.has(id));
  const pickIn = (slot) => result.slots?.[slot]?.pick?.ownedId ?? null;
  const lockedIn = (slot) => result.slots?.[slot]?.reason?.code === 'REQUIRED';
  const ofRow = (list, code, row) => listOf(list).filter((entry) => entry?.code === code && listOf(entry.params?.anyOf).some((name) => row.names.includes(name)));
  const warns = (line) => listOf(line?.reasons).some((entry) => entry?.code === 'INV_NEEDS_SHIELD');

  const applying = look.rows.filter(applies);
  // The slots some row decides: a REQUIRED there is that row's, whatever another row says.
  const decided = new Set(applying.filter((row) => !exempt(row) && counts(row)).flatMap((row) => row.slots));

  // → 'exempt' | 'waits' | 'notJudged' | 'judged', with every fault of the row handed to `fault`.
  function judge(row, fault) {
    const blockers = ofRow(result.blockers, 'MISSING_REQUIRED', row);
    const notes = ofRow(result.notes, 'REQUIRED_NOTE', row);
    const lines = listOf(result.required).filter((line) => line?.rowId === row.id);
    const lockedAside = row.slots.some((slot) => lockedIn(slot) && !decided.has(slot));

    if (exempt(row)) {
      if (blockers.length > 0 || notes.length > 0) fault('the account is exempt, and a sentence names the row');
      if (lockedAside) fault('the account is exempt, and a slot is locked for the row');
      if (lines.length > 0) fault('the account is exempt, and a line lists the row');
      return 'exempt';
    }
    if (!counts(row)) {
      if (blockers.length > 0) fault('it is not known to count here, and it is reported as missing');
      if (lockedAside) fault('it is not known to count here, and a slot is locked for it');
      return 'waits';
    }
    if (row.kind === null) {
      fault('the check cannot read the row');
      return 'judged';
    }

    // Reported as missing exactly when nothing of the row was counted, and then once.
    const reported = (nothing) => {
      if (nothing && blockers.length === 0) fault('nothing of it counts, and no blocker says so');
      if (nothing && blockers.length > 1) fault('it is reported as missing more than once');
      if (!nothing && blockers.length > 0) fault('it is reported as missing, and the bank holds what it asks for');
    };
    // Where nothing is picked, the row is said by its note.
    const noted = () => {
      if (notes.length === 0) fault('nothing is picked, and no note says what the row asks for');
    };

    if (row.kind === 'worn') {
      const [slot] = row.slots;
      // The entries that count for the account, and the ids of those of them the bank holds.
      const open = row.entries.filter((entry) => met(entry.when));
      const counted = open.filter((entry) => inBank(entry.ids)).flatMap((entry) => entry.ids);
      reported(counted.length === 0);
      if (counted.length === 0) {
        if (picked && lockedIn(slot)) fault(`nothing of it counts, and the ${slot} slot is locked for it`);
      } else if (!picked) {
        noted();
      } else if (!(lockedIn(slot) && counted.includes(pickIn(slot)))) {
        // Not locked in: only a table that ranks the slot itself may leave it so, and then a
        // note names the row where the pick is another item.
        if (!wikiRanks(row) || lockedIn(slot)) fault(`the ${slot} slot does not hold an item of the row as required`);
        else if (!open.some((entry) => entry.ids.includes(pickIn(slot))) && notes.length === 0) fault(`the ${slot} slot holds another item, and no note names the row`);
      } else {
        const named = (pattern) => (id) => facts.held.has(id) && pattern.test(look.gearOf(id)?.name ?? '');
        const worn = look.gearOf(pickIn(slot))?.name ?? '';
        if (counted.some(named(SLAYER_HELMET)) && !SLAYER_HELMET.test(worn)) fault(`a Slayer helmet is in the bank, and the ${slot} slot holds a plain item of the row`);
        else if (counted.some(named(IMBUED_HELMET)) && !IMBUED_HELMET.test(worn)) fault(`an imbued Slayer helmet is in the bank, and the ${slot} slot holds one that is not`);
      }
      return 'judged';
    }

    if (row.kind === 'set') {
      const complete = row.pieces.length > 0 && row.pieces.every((piece) => inBank(piece.ids));
      const holds = (piece) => piece.ids.includes(pickIn(piece.slot));
      const lockedAny = row.pieces.some((piece) => lockedIn(piece.slot));
      reported(!complete);
      if (!complete) {
        if (picked && lockedAny) fault('not every piece is in the bank, and a slot is locked for the set');
      } else if (!picked) {
        noted();
      } else if (!row.pieces.every((piece) => lockedIn(piece.slot) && holds(piece))) {
        if (!wikiRanks(row) || lockedAny) fault('every piece is in the bank, and the slots do not hold them as required');
        else if (!row.pieces.every(holds) && notes.length === 0) fault('a slot holds another item, and no note names the set');
      }
      return 'judged';
    }

    if (row.kind === 'weapon') {
      const part = row.anyOf ?? (stated === null ? null : row.byClass[stated]);
      if (part === null || part === undefined || (Array.isArray(part) && part.length === 0)) return 'notJudged';

      if (Array.isArray(part)) {
        const ids = part.flatMap((entry) => entry.ids);
        reported(!inBank(ids));
        if (!inBank(ids)) return 'judged';
        if (!picked) noted();
        else if (!ids.includes(pickIn('weapon'))) fault('a weapon of the row is in the bank, and the weapon is another');
        return 'judged';
      }

      // Ranged: a bow or a crossbow counts when ammunition of the row that it fires is held.
      const ammoIds = part.ammo.flatMap((entry) => entry.ids);
      const kinds = new Set(ammoIds.filter((id) => facts.held.has(id)).map((id) => ammoKind(look.gearOf(id))));
      const fires = (weapon) => weapon?.slot === 'weapon' && part.categories.includes(weapon.category) && kinds.has(firedBy(weapon));
      const found = [...facts.held].some((id) => fires(look.gearOf(id)));
      reported(!found);
      if (!found) return 'judged';
      if (!picked) noted();
      else {
        if (!part.categories.includes(look.gearOf(pickIn('weapon'))?.category)) fault("the weapon is of none of the row's categories");
        if (!ammoIds.includes(pickIn('ammo'))) fault('the ammunition is none of the row');
      }
      return 'judged';
    }

    if (row.kind === 'twoWay') {
      const [slot] = row.slots;
      const shields = row.entries.filter((entry) => met(entry.when)).flatMap((entry) => entry.ids);
      const immunity = look.membersHeld(IMMUNITY_CLASS, facts.held);
      const warned = lines.some(warns);
      const state = immunity.length > 0 ? 'immune' : inBank(shields) ? 'shield' : look.membersHeld(SHIELDED_CLASS, facts.held).length > 0 ? 'potionOnly' : 'none';
      reported(state === 'none');
      if (state === 'immune') {
        if (!lines.some((line) => immunity.includes(line.ref?.id))) fault('a potion of immunity is in the bank, and no line shows one');
        if (warned) fault('a potion of immunity is in the bank, and a line says that a potion needs a shield');
      }
      if (state === 'shield') {
        if (picked && !(lockedIn(slot) && shields.includes(pickIn(slot)))) fault(`a shield of the row is in the bank, and the ${slot} slot does not hold one as required`);
        if (warned) fault('a shield of the row is in the bank, and a line says that a potion needs one');
      }
      if (state === 'potionOnly' && !warned) fault('a potion that needs a shield is all the bank holds, and no line says so');
      return 'judged';
    }

    // Something to carry. A reminder names no item: the app looks for nothing.
    const items = row.entries.filter((entry) => entry.name !== null);
    if (items.length === 0) {
      reported(false);
      if (lines.length !== 1 || lines[0].status !== null) fault('a reminder has one line, without a status');
      return 'judged';
    }
    const found = items.some((entry) => (entry.cls === null ? inBank(entry.ids) : look.membersHeld(entry.cls, facts.held).length > 0));
    reported(!found);
    const status = found ? 'owned' : 'missing';
    if (lines.length !== 1 || lines[0].status !== status) fault(`it has no one line that says "${status}"`);
    return 'judged';
  }

  for (const row of applying) {
    const faults = [];
    const state = judge(row, (what) => faults.push(what));
    if (state !== 'exempt') tally.applied += 1;
    if (state === 'notJudged') tally.notJudged += 1;
    if (ofRow(result.blockers, 'MISSING_REQUIRED', row).length > 0) tally.missing += 1;
    if (faults.length > 0) tally.notReported += 1;
    tally.problems.push(...faults.map((what) => `row ${row.id}: ${what}`));
  }
  return tally;
}

// → [string]: what requiredCheck() finds wrong with the required items of one setup; [] for a
// setup that reports every row as the table asks.
export function requiredProblems({ view, run = null, account, data }) {
  return requiredCheck({ view, run, account, data }).problems;
}

// Whether a requirement cannot be met without an active Slayer task.
const needsTask = (req) => req?.t === 'slayerTask'
  || (req?.t === 'all' && listOf(req.of).some(needsTask))
  || (req?.t === 'any' && listOf(req.of).length > 0 && req.of.every(needsTask));

// entry: what the catalogue says of a boss. → whether its hard requirements ask for a Slayer task.
export const isTaskOnly = (entry) => listOf(entry?.hard).some(needsTask);

// view: a SetupView of a boss. entry: what the catalogue says of it.
// → [string]: what is wrong with a setup of a boss that is only fought on a Slayer task (Kraken,
// Cerberus): it is for a task whatever the account is on, the switch for one is not offered, and one
// note says why. Of any other boss no note says so. [] without a result.
export function taskOnlyProblems(view, entry) {
  if (!isObject(view?.result)) return [];
  const said = listOf(view.result.notes).filter((note) => note?.code === 'TASK_ONLY').length;
  if (!isTaskOnly(entry)) return said === 0 ? [] : ['a note says that the boss is only fought on a task, and its entry does not'];
  return [
    ...(view.result.context?.onTask === true ? [] : ['the setup is not for a task']),
    ...(view.taskSwitch === false ? [] : ['the on-task switch is offered']),
    ...(said === 1 ? [] : [`${said} notes say that the boss is only fought on a task`]),
  ];
}
