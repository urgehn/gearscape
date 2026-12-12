// The Wilderness pass of the dry run (scripts/dry-run.mjs; the Wilderness plan, task 9): every boss
// fought in the Wilderness or reached through it, and every Slayer category Krystilia assigns as a
// task from her, for the bank given, each setup held against a check of this script's own.
//
// The check (wildernessCheck) works out what an item costs to lose, what the game compares it by
// and what is held against the limit (W§5.2, with the plan's D7, D8, D25 and D27) by itself: it
// reads the death table (src/shared/data/death-items.json), the rows of the item index with their
// values, the equipment rows, the alias map and the prices of the seeded datasets, resolves a name
// of the table by its own lookup of the item rows, and follows the alias map to the name's family.
// It asks src/shared/setup/risk.js and select.js for nothing (the plan's D22 and rule 20): a wrong
// number there would otherwise be checked against itself. Which items a locked slot could wear
// instead it reads with the dry run's own reading of the table of required items
// (scripts/dry-run-required.mjs). Which weapons and ammunition the wiki lists for a setup it reads
// from the gear page, parsed as data by the app's page reader (src/shared/setup/page.js), and
// matches their names to what the account holds by its own lookups (the stage 3b part 1 plan, 5.1).
// With the switch on, a stand-in an inventory draws for a gear switch (the set alternative plan, D7)
// must cost the limit or less to lose by the same numbers; the inventory's figure counts it by the
// item it is drawn as.
//
// It prints counts and times only, never a name of the account or an item it holds; a line of
// `problems` names the run, the setup and the item, and for a synthetic bank that is fixture data.

import { performance } from 'node:perf_hooks';
import { applyPartial, emptyAccount, sectionValue } from '../src/shared/account.js';
import { parsePage } from '../src/shared/setup/page.js';
import { requiredCheckData, requiredSlotItems } from './dry-run-required.mjs';
import { testAccount } from './smoke-profile.mjs';

// The settings the rulings offer (rulings 1 and 5), and the defaults. The app's own copies are in
// risk.js, which this module does not read; a test holds the two equal.
export const WILDERNESS_KEPT = Object.freeze([3, 4, 1, 0]);
export const WILDERNESS_LIMITS = Object.freeze([10000, 25000, 50000, 100000]);
export const WILDERNESS_DEFAULTS = Object.freeze({ kept: 3, limit: 25000 });
// W§5.7: an item at risk is worth at most 80% of the cheapest keeper.
export const WILDERNESS_ORDER_MARGIN = 1.25;
// The most one setup may take, in milliseconds: the budget of a setup of the boss pass.
export const WILDERNESS_BUDGETS_MS = Object.freeze({ slowestSetup: 100 });

// The settings of the pass: the default (3 kept, 25,000 gp, the switch on), the default with the
// switch off, and every other pair of the kept settings and the limits with the switch on; the
// default pair stands once. 17 entries.
export const WILDERNESS_SETTINGS = Object.freeze([
  { kept: WILDERNESS_DEFAULTS.kept, limit: WILDERNESS_DEFAULTS.limit, on: true },
  { kept: WILDERNESS_DEFAULTS.kept, limit: WILDERNESS_DEFAULTS.limit, on: false },
  ...WILDERNESS_KEPT.flatMap((kept) => WILDERNESS_LIMITS.map((limit) => ({ kept, limit, on: true })))
    .filter(({ kept, limit }) => kept !== WILDERNESS_DEFAULTS.kept || limit !== WILDERNESS_DEFAULTS.limit),
].map((entry) => Object.freeze(entry)));

// The faults of a setup, in the order the report and the verdict name them.
export const WILDERNESS_FAULTS = Object.freeze([
  'threw', 'riskMissing', 'unprotectedAbove', 'withinMargin', 'keptBeyondSetting', 'keptNotByOrder', 'figureLeavesOut', 'neverWornWorn', 'weaponOverLimit', 'ammoOverLimit', 'standInOverLimit',
  'riskWhereNone', 'golden',
]);
const FAULT_LABELS = Object.freeze({
  threw: ['call into the engines threw', 'calls into the engines threw'],
  riskMissing: ['setup is without its risk', 'setups are without their risk'],
  unprotectedAbove: ['unprotected item is worth more than a protected one', 'unprotected items are worth more than a protected one'],
  withinMargin: ['unprotected item is worth nearly as much as a protected one', 'unprotected items are worth nearly as much as a protected one'],
  keptBeyondSetting: ['setup keeps more than the setting', 'setups keep more than the setting'],
  keptNotByOrder: ['setup keeps other items than the game does', 'setups keep other items than the game does'],
  figureLeavesOut: ['figure leaves something out', 'figures leave something out'],
  neverWornWorn: ['never-worn item is worn', 'never-worn items are worn'],
  weaponOverLimit: ['weapon is worn over the limit where a listed one would do', 'weapons are worn over the limit where a listed one would do'],
  ammoOverLimit: ['stack of ammunition is brought over the limit where a listed one would do', 'stacks of ammunition are brought over the limit where a listed one would do'],
  standInOverLimit: ['stand-in of an inventory costs more than the limit to lose', 'stand-ins of inventories cost more than the limit to lose'],
  riskWhereNone: ['risk code stands outside the Wilderness', 'risk codes stand outside the Wilderness'],
  golden: ['golden line differs', 'golden lines differ'],
});
const REPORT_LABELS = Object.freeze({
  threw: 'calls into the engines that threw',
  riskMissing: 'setups without their risk',
  unprotectedAbove: 'unprotected items worth more than a protected one',
  withinMargin: 'unprotected items within the margin of a protected one',
  keptBeyondSetting: 'kept items beyond the setting',
  keptNotByOrder: 'kept items not in the order of the game',
  figureLeavesOut: 'figures that leave something out',
  neverWornWorn: 'never-worn items worn',
  weaponOverLimit: 'weapons over the limit',
  ammoOverLimit: 'ammunition over the limit',
  standInOverLimit: 'stand-ins over the limit',
  riskWhereNone: 'risk codes outside the Wilderness',
  golden: 'golden lines that differ',
});

// The slots an item is worn in, in the order of the setup (WORN_SLOTS of gearCell.js).
const WORN = Object.freeze(['weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring']);
const MODES = Object.freeze(['bank', 'recommended']);
const BOSS_ZONES = Object.freeze(['in', 'approach']);
const TASK_ZONE = 'task';
const BOSS_PREFIX = 'boss:';
// The master whose tasks must be done in the Wilderness.
export const WILDERNESS_MASTER = 'Krystilia';
// Invented figures of a task from her. The pass reads none of them.
const TASK_FIGURES = Object.freeze({ amount: 87, initialAmount: 130, points: 120, streak: 14 });
// The codes only a setup with a risk profile may carry (W§7.9).
const RISK_CODE = /^(?:RISK_|SKIP_RISK_)|^WILDERNESS_BOSS$/;
// Ammunition a weapon fires, by its name: a stack of unknown size, in no figure (the plan's D20).
const FIRED = /arrow|bolt|dart|javelin/i;
// The stack the rule holds the ammunition a weapon fires to (the stage 3b part 1 plan, D2).
const AMMO_STACK = 100;
// The containers an account holds items in, as the sections name them.
const ITEM_SECTIONS = Object.freeze(['bank', 'inventory', 'equipment', 'storage']);
// The bows that make their own arrows, by the start of their name, and the weapons whose
// ammunition is named by a word of its own: what a weapon fires, by this check's own reading of an
// equipment row (its name, then its category).
const OWN_AMMO_BOWS = Object.freeze(['bow of faerdhinen', 'crystal bow', "craw's bow", 'webweaver bow']);
// What the death table and the item rows say of a copy (W§5.2, D7): locked with a Trouver
// parchment, and the state of a version (the broken version of a Barrows piece, D8).
const LOCKED_ANCHOR = /^locked\b/i;
const LOCKED_NAME = /\(l\)/i;
const BROKEN_VERSIONS = new Set(['Broken', '0']);
const BROKEN_ANCHOR = /\b(?:broken|mangled|damaged)\b/i;
// The most hops of the alias map followed from one id, as the item index of the app follows them.
const ALIAS_HOPS = 8;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);
const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : '');
const distinct = (values) => [...new Set(values)];
const known = Number.isFinite;
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const plural = (count, [one, many]) => `${count} ${count === 1 ? one : many}`;

function push(map, key, value) {
  if (map.has(key)) map.get(key).push(value);
  else map.set(key, [value]);
}

// The price of an entry of the price data: halfway between the two sides, or the one that is
// there; a side counts as a positive number. null for no price, never 0.
function midOf(entry) {
  const side = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);
  const high = side(entry?.high);
  const low = side(entry?.low);
  if (high !== null && low !== null) return (high + low) / 2;
  return high ?? low;
}

// --- The runs ----------------------------------------------------------------------------------

// bosses: [{ key, name, wilderness }], the rows of the boss table. krystiliaCategories: the Slayer
// categories with a monster Krystilia assigns.
// → [WildernessRun] in a fixed order: every boss with a zone, then every category as a task from
//   her, through the exporter.
//   { kind: 'boss', label, activityId, zone: 'in'|'approach' }
//   { kind: 'task', label, category, zone: 'task' }
// zone: the zone the setups of the run must carry; a choice of a task that is a boss with a zone of
// its own carries that one (callZone of context.js), which the pass reads from the boss table.
export function wildernessRuns({ bosses = [], krystiliaCategories = [] } = {}) {
  const runs = [];
  for (const boss of listOf(bosses).filter((row) => isText(row?.key) && BOSS_ZONES.includes(row?.wilderness?.zone))) {
    runs.push({ kind: 'boss', label: isText(boss.name) ? boss.name : boss.key, activityId: `${BOSS_PREFIX}${boss.key}`, zone: boss.wilderness.zone });
  }
  for (const category of distinct(listOf(krystiliaCategories).filter(isText))) {
    runs.push({ kind: 'task', label: category, category, zone: TASK_ZONE });
  }
  return runs;
}

// bankName: one of the synthetic banks. at: when the account was synced. run: a run of
// wildernessRuns() ({ kind: 'boss' } for no task). → the account "Test Main" of the run, built from
// an empty one on every call: for a task run on that task from Krystilia, as the exporter writes it
// (who gave it is known from the exporter alone, the plan's D18); held in memory only.
export function wildernessAccount(bankName, at, run) {
  const slayer = run?.kind === 'task'
    ? { task: run.category, ...TASK_FIGURES, location: null, bossName: null, master: WILDERNESS_MASTER, unlocks: {}, autoKill: {} }
    : null;
  return applyPartial(emptyAccount('rsn:test main', 'Test Main'), testAccount(bankName, at, { slayer }), at).account;
}

// --- What the check reads ----------------------------------------------------------------------

// tables: the curated tables (deathItems, bossKeys, slayerRequiredItems, …). values: the dataset
// values of the dry run, by name.
// → what wildernessCheck() reads, with nothing the engines built:
//   { table, prices, required, bossZone(activityId) → 'in'|'approach'|null, nameOf(id),
//     priceOf(id) → number|null, riskOf(id) → OwnRisk }
//   required: requiredCheckData() of the table of required items.
//   OwnRisk { loss, basis, keepValue, limitValue }: W§5.2 by this check's own reading.
export function wildernessCheckData(tables, values) {
  const table = isObject(tables?.deathItems) ? tables.deathItems : null;
  const prices = isObject(values?.prices) ? values.prices : null;

  // The item rows: by page, by name, and the row that owns an id (the default version first, then
  // by its sub, then by its lowest id, as the item index orders the versions of a page).
  const rowOrder = (a, b) => Number(b.isDefault === true) - Number(a.isDefault === true) || compareText(String(a.sub ?? a.page), String(b.sub ?? b.page)) || a.ids[0] - b.ids[0];
  const rows = listOf(values?.['item-index']?.rows).filter((row) => isObject(row) && isText(row.page) && Array.isArray(row.ids) && row.ids.length > 0);
  const byPage = new Map();
  const byName = new Map();
  const owner = new Map();
  for (const row of rows) {
    push(byPage, lower(row.page), row);
    if (isText(row.name)) push(byName, lower(row.name), row);
    for (const id of row.ids) {
      const current = owner.get(id);
      if (!current || rowOrder(row, current) < 0) owner.set(id, row);
    }
  }
  for (const list of byPage.values()) list.sort(rowOrder);
  // A name's rows: the page of that name first, then the shortest page.
  for (const [key, list] of byName) list.sort((a, b) => Number(lower(b.page) === key) - Number(lower(a.page) === key) || a.page.length - b.page.length || rowOrder(a, b));
  const idsOf = (list) => distinct(listOf(list).flatMap((row) => row.ids));
  const idsOfPage = (page) => idsOf(byPage.get(lower(page)));

  // The equipment rows, by id (the first of an id) and by exact name.
  const gearById = new Map();
  const gearByName = new Map();
  for (const row of listOf(values?.equipment)) {
    if (!isObject(row) || !Number.isInteger(row.id) || !isText(row.name) || gearById.has(row.id)) continue;
    gearById.set(row.id, row);
    push(gearByName, row.name, row.id);
  }
  const gearIdsOf = (name) => [...(gearByName.get(name) ?? [])].sort((a, b) => a - b);

  // The alias map: every id it sends to an id, by way of others too.
  const sentTo = new Map();
  for (const [key, base] of Object.entries(isObject(values?.aliases) ? values.aliases : {})) {
    if (!/^\d+$/.test(key) || !Number.isInteger(base) || Number(key) === base) continue;
    push(sentTo, base, Number(key));
  }
  const aliasesOf = (id) => {
    const found = new Set();
    let level = [id];
    for (let hop = 0; hop < ALIAS_HOPS && level.length > 0; hop += 1) {
      level = distinct(level.flatMap((base) => sentTo.get(base) ?? [])).filter((alias) => alias !== id && !found.has(alias));
      level.forEach((alias) => found.add(alias));
    }
    return [...found];
  };
  // The family of an id: every version of its page, and the copies the alias map sends there. An
  // id no row holds is its own family.
  const family = (id) => {
    const row = owner.get(id);
    if (!row) return [id];
    const ids = idsOfPage(row.page);
    return distinct([...ids, ...ids.flatMap(aliasesOf)]);
  };
  // A name of a curated table: an item page or an equipment name; it names their ids directly
  // and stands for the family of each (D25).
  const directIds = (name) => (isText(name) ? distinct([...idsOfPage(name), ...gearIdsOf(name)]) : []);
  const familyIds = (name) => distinct(directIds(name).flatMap(family));

  const mapping = isObject(values?.mapping) ? values.mapping : {};
  const nameOf = (id) => owner.get(id)?.name ?? gearById.get(id)?.name ?? (isObject(mapping[id]) ? mapping[id].name : null) ?? `Item ${id}`;
  const tradeable = (id) => owner.get(id)?.tradeable ?? null;
  const ownPrice = (id) => (prices === null ? null : midOf(prices[id]));
  // tradeOf's rule: its own price, else the cheapest of the versions of its page that are traded.
  const priceOf = (id) => {
    if (!Number.isInteger(id)) return null;
    const own = ownPrice(id);
    if (own !== null) return own;
    const page = owner.get(id)?.page;
    const traded = distinct([id, ...(page === undefined ? [] : idsOfPage(page))]).filter((version) => tradeable(version) === true);
    const others = traded.map(ownPrice).filter((price) => price !== null);
    return others.length > 0 ? Math.min(...others) : null;
  };
  // The item a name of the table is priced by: the item the name itself names, else the version
  // its page is shown by, else its equipment row.
  const idOfName = (name) => (isText(name) ? idsOf(byName.get(lower(name)))[0] ?? byPage.get(lower(name))?.[0]?.ids[0] ?? gearIdsOf(name)[0] ?? null : null);

  // Which entry of the table an id belongs to (D25): one a name of it names directly, else the
  // first whose families reach it.
  const ownersOf = (entries) => {
    const direct = new Map();
    const reached = new Map();
    for (const { key, names } of entries) {
      for (const name of names) {
        for (const id of directIds(name)) if (!direct.has(id)) direct.set(id, key);
        for (const id of familyIds(name)) if (!reached.has(id)) reached.set(id, key);
      }
    }
    return (id) => direct.get(id) ?? reached.get(id) ?? null;
  };
  const namesOf = (entry) => listOf(entry?.items).filter(isText);
  const deathRows = listOf(table?.rows).filter(isObject);
  const lockedMangled = listOf(table?.lockedMangled).filter(isObject);
  const alwaysLost = listOf(table?.alwaysLost).filter(isObject);
  const entryOf = ownersOf([
    ...deathRows.map((row, at) => ({ key: { list: 'row', at }, names: namesOf(row) })),
    ...lockedMangled.map((entry, at) => ({ key: { list: 'lockedMangled', at }, names: namesOf(entry) })),
    ...alwaysLost.map((entry, at) => ({ key: { list: 'alwaysLost', at }, names: namesOf(entry) })),
  ]);
  const keepValues = listOf(table?.keepValues).filter(isObject);
  const keepValueOf = ownersOf(keepValues.map((entry, at) => ({ key: at, names: namesOf(entry) })));
  const pieceOf = ownersOf(listOf(table?.keepByBroken).filter(isObject).flatMap(namesOf).map((name) => ({ key: name, names: [name] })));
  const isBroken = (id) => (gearById.has(id) ? BROKEN_VERSIONS.has(gearById.get(id).version) : BROKEN_ANCHOR.test(owner.get(id)?.anchor ?? ''));
  // The broken version of a Barrows piece: of the id's own page, else of the page of its name.
  const brokenOf = (id) => {
    const name = pieceOf(id);
    if (name === null) return null;
    const page = owner.get(id)?.page;
    return (page === undefined ? undefined : idsOfPage(page).find(isBroken)) ?? directIds(name).find(isBroken) ?? null;
  };
  const amount = (value) => (Number.isFinite(value) && value >= 0 ? value : null);
  const sum = (values) => (values.some((value) => value === null) ? null : values.reduce((total, value) => total + value, 0));
  const isLocked = (id) => LOCKED_ANCHOR.test(owner.get(id)?.anchor ?? '') || LOCKED_NAME.test(nameOf(id));

  // W§5.2: the loss by the first rule that matches, then the keep value and the limit value.
  const loss = (id) => {
    const price = priceOf(id);
    if (price !== null) return { loss: price, basis: 'price' };
    const owned = entryOf(id);
    const row = owned?.list === 'row' ? deathRows[owned.at] : null;
    if (row?.kind === 'kept') return { loss: 0, basis: 'kept' };
    const plus = isText(row?.plusPriceOf) ? [priceOf(idOfName(row.plusPriceOf))] : [];
    if (row?.kind === 'broken' && row.aboveLevel20 !== 'lost') return { loss: sum([amount(row.repair), ...plus]), basis: 'repair' };
    const lost = row?.kind === 'broken' && row.aboveLevel20 === 'lost';
    if (isLocked(id) && (lost || owned?.list === 'lockedMangled')) return { loss: amount(table?.mangledRepair), basis: 'mangled' };
    if (lost) return { loss: null, basis: 'gone' };
    if (row?.kind === 'converted') return { loss: sum([...listOf(row.to).map((name) => priceOf(idOfName(name))), ...plus]), basis: 'converted' };
    if (row?.kind === 'rebuy' || row?.kind === 'perdu') return { loss: amount(row.price), basis: row.kind };
    return { loss: null, basis: 'unknown' };
  };
  const risks = new Map();
  const riskOf = (id) => {
    if (!risks.has(id)) {
      const own = loss(id);
      let keepValue;
      if (own.basis === 'price') {
        const broken = brokenOf(id);
        keepValue = (broken === null ? null : ownPrice(broken)) ?? own.loss;
      } else if (own.basis === 'converted' && own.loss !== null) {
        keepValue = own.loss;
      } else {
        const at = keepValueOf(id);
        keepValue = (at === null ? null : amount(keepValues[at].value)) ?? amount(owner.get(id)?.value) ?? own.loss;
      }
      // The item itself is always lost: an entry of alwaysLost that is no weapon (a revenant
      // weapon loses its ether) and no rune pouch (its runes), the review's finding 7.
      const owned = entryOf(id);
      const note = owned?.list === 'alwaysLost' ? alwaysLost[owned.at].note : null;
      const always = note !== null && note !== 'runePouch' && gearById.get(id)?.slot !== 'weapon';
      risks.set(id, Object.freeze({ ...own, keepValue, limitValue: own.loss ?? keepValue, alwaysLost: always }));
    }
    return risks.get(id);
  };

  const zones = new Map(listOf(tables?.bossKeys?.rows).filter((row) => isText(row?.key)).map((row) => [`${BOSS_PREFIX}${row.key}`, BOSS_ZONES.includes(row.wilderness?.zone) ? row.wilderness.zone : null]));

  // The gear pages of the seeded data, each parsed once: the variant of an id ("<page>#g<n>"), whose
  // lists this check reads by the names written in them.
  const gearPages = isObject(values?.['gear-tables']?.pages) ? values['gear-tables'].pages : {};
  const parsed = new Map();
  const variantOf = (variantId) => {
    if (!isText(variantId) || !variantId.includes('#')) return null;
    const title = variantId.slice(0, variantId.lastIndexOf('#'));
    if (!parsed.has(title)) parsed.set(title, Object.hasOwn(gearPages, title) && isObject(gearPages[title]) ? parsePage(gearPages[title]) : null);
    return listOf(parsed.get(title)?.variants).find((variant) => variant?.id === variantId) ?? null;
  };
  return {
    table,
    prices,
    required: requiredCheckData(tables, values),
    bossZone: (activityId) => zones.get(activityId) ?? null,
    nameOf,
    priceOf,
    riskOf,
    variantOf,
    // The items a name of a gear list names: of its item page and of its equipment rows.
    idsNamed: directIds,
    gearOf: (id) => gearById.get(id) ?? null,
    isBroken,
  };
}

// The names a list of a variant writes, by its cells in row order: of the first part of each cell
// (part 'first'), of the parts behind a "+" ('later'), or of all, up to a cell that says "None".
function namesIn(variant, lists, part = 'all') {
  const names = [];
  for (const list of lists) {
    const cells = [...listOf(variant?.gear?.slots?.[list])].filter(isObject).sort((a, b) => a.row - b.row);
    for (const cell of cells) {
      if (isText(cell.text)) {
        if (/^none\.?$/i.test(cell.text.trim())) break;
        continue;
      }
      const parts = listOf(cell.parts);
      const taken = part === 'first' ? parts.slice(0, 1) : part === 'later' ? parts.slice(1) : parts;
      for (const each of taken) for (const tier of listOf(each?.tiers)) for (const alt of listOf(tier?.alts)) if (isText(alt?.wikiName)) names.push(alt.wikiName);
    }
  }
  return distinct(names);
}

// What a weapon fires from the ammunition slot, by this check's own reading of its equipment row:
// 'arrow', 'bolt', 'boltRack', 'javelin', 'atlatlDart', or null for none.
function firedBy(gear) {
  const name = lower(gear?.name);
  if (name.includes('ballista')) return 'javelin';
  if (name.includes('atlatl')) return 'atlatlDart';
  if (OWN_AMMO_BOWS.some((bow) => name.startsWith(bow))) return null;
  if (gear?.category === 'Bow') return 'arrow';
  if (gear?.category === 'Crossbow') return name.startsWith("karil's crossbow") ? 'boltRack' : 'bolt';
  return null;
}
// The kinds of weapon a variant's labels ask for, by this check's own reading of their words (the
// label hint of amendment 8.4): a test of an equipment row, or null where the labels name none.
// "Ranged (crossbow)" asks for no bow.
const LABEL_WEAPONS = Object.freeze([
  { words: ['crossbow'], accepts: (gear) => gear?.category === 'Crossbow' },
  { words: ['blowpipe'], accepts: (gear) => lower(gear?.name).includes('blowpipe') },
  { words: ['bow', 'tbow', 'bowfa'], unless: 'crossbow', accepts: (gear) => gear?.category === 'Bow' },
  { words: ['atlatl'], accepts: (gear) => lower(gear?.name).includes('atlatl') },
  { words: ['chin', 'chinchompa'], accepts: (gear) => gear?.category === 'Chinchompas' },
  { words: ['scythe'], accepts: (gear) => gear?.category === 'Scythe' },
]);
function labelAsks(variant) {
  const words = new Set([variant?.tabLabel, variant?.style].flatMap((label) => lower(label).match(/[a-z']+/g) ?? []));
  const asked = LABEL_WEAPONS.filter((rule) => rule.words.some((word) => words.has(word)) && !(rule.unless && words.has(rule.unless)));
  return asked.length === 0 ? null : (gear) => asked.some((rule) => rule.accepts(gear));
}

// The kind of fighting a weapon-slot item is for, by this check's own reading of its equipment row
// (the review of stage 3b part 1, finding 1): 'ranged' for what fires from the ammunition slot or is
// thrown, 'magic' for a staff or a wand whose magic attack is above 0 and at least a quarter of its
// best melee attack (the amendment's §8.5) and where its magic attack is its largest, 'melee' where a
// melee attack or its strength is above 0; null for an item of no attack speed or none of those (a
// greegree, a tool).
const RANGED_KINDS = ['Bow', 'Crossbow', 'Thrown', 'Chinchompas'];
// §8.5: a staff is magic while its magic attack is at least this share of its best melee attack.
const STAFF_MAGIC_SHARE = 0.25;
export function fightOf(gear) {
  if (!isObject(gear) || gear.slot !== 'weapon' || !(gear.speed >= 2)) return null;
  const at = gear.offensive ?? {};
  const melee = Math.max(at.stab ?? 0, at.slash ?? 0, at.crush ?? 0);
  if (RANGED_KINDS.includes(gear.category) || firedBy(gear) !== null) return 'ranged';
  // A staff or a wand with a magic attack is for magic (an Ancient staff's crush, 40 to its magic
  // 15, is not what it is worn for), unless its melee attack is more than four times its magic
  // attack: the set alternative plan's void bank found Ahrim's staff (magic 15, crush 65), which
  // §8.5 makes a melee weapon, as it does the Staff of the Dead and the flails.
  if (/staff|wand/i.test(gear.category ?? '') && (at.magic ?? 0) > 0 && (at.magic ?? 0) >= STAFF_MAGIC_SHARE * melee) return 'magic';
  if ((at.magic ?? 0) > melee && (at.magic ?? 0) >= (at.ranged ?? 0)) return 'magic';
  if ((at.ranged ?? 0) > melee) return 'ranged';
  return melee > 0 || (gear.bonuses?.str ?? 0) > 0 ? 'melee' : null;
}

// The kind of a piece of ammunition, by its name.
function kindOfAmmo(name) {
  const text = lower(name);
  if (text === 'bolt rack') return 'boltRack';
  if (text.includes('bolt')) return 'bolt';
  if (text.includes('arrow')) return 'arrow';
  if (text.includes('javelin')) return 'javelin';
  return text === 'atlatl dart' ? 'atlatlDart' : null;
}

// The ids an account holds in any container, without those marked "I can't use this".
function heldBy(account) {
  const marked = new Set(listOf(account?.manual?.unusable));
  const held = new Set();
  for (const name of ITEM_SECTIONS) {
    for (const item of listOf(sectionValue(account, name)?.items)) {
      if (Number.isInteger(item?.id) && item.qty > 0 && !marked.has(item.id)) held.add(item.id);
    }
  }
  return held;
}

// --- The check of one setup --------------------------------------------------------------------

// The settings as riskProfile() of the app reads them: kept and limit among those offered, else the
// defaults; the switch on unless the activity is in wildernessRiskOff.
function profileOf(settings, activityId) {
  const kept = WILDERNESS_KEPT.includes(settings?.wildernessKept) ? settings.wildernessKept : WILDERNESS_DEFAULTS.kept;
  const limit = WILDERNESS_LIMITS.includes(settings?.wildernessLimit) ? settings.wildernessLimit : WILDERNESS_DEFAULTS.limit;
  return { kept, limit, on: !listOf(settings?.wildernessRiskOff).includes(activityId) };
}

// Every reason of a view, wherever it stands.
function reasonsIn(value, into = []) {
  if (Array.isArray(value)) value.forEach((entry) => reasonsIn(entry, into));
  else if (isObject(value)) {
    if (typeof value.code === 'string' && typeof value.provenance === 'string') into.push(value);
    else Object.values(value).forEach((entry) => reasonsIn(entry, into));
  }
  return into;
}

// The K entries the game keeps (W§5.6 step 11): by keep value, highest first, one not known below
// every known one; between equal keep values the one that costs less to lose, a loss not known less
// than any; then the order given. What is always lost (alwaysLost) is never kept.
function keptBy(entries, kept) {
  const byKeep = (a, b) => {
    if (known(a.keepValue) !== known(b.keepValue)) return known(a.keepValue) ? -1 : 1;
    if (known(a.keepValue) && a.keepValue !== b.keepValue) return b.keepValue - a.keepValue;
    if (known(a.loss) !== known(b.loss)) return known(a.loss) ? 1 : -1;
    return known(a.loss) ? a.loss - b.loss : 0;
  };
  return entries.filter((entry) => entry.alwaysLost !== true).map((entry, at) => ({ entry, at })).sort((a, b) => byKeep(a.entry, b.entry) || a.at - b.at).slice(0, kept).map(({ entry }) => entry);
}

const keyOf = (entry) => `${entry?.place}#${entry?.ownedId}`;
const zeroFaults = () => Object.fromEntries(WILDERNESS_FAULTS.map((fault) => [fault, 0]));
// W§5.6, Values: an item is wearable unless it is lost for good, or its loss is not known and its
// keep value is above the limit or not known; a wearable item is cheap when its limit value is at
// most the limit. own: an OwnRisk of wildernessCheckData().
export const wearableUnder = (own, limit) => own.basis !== 'gone' && (known(own.loss) || (known(own.keepValue) && own.keepValue <= limit));
export const cheapUnder = (own, limit) => wearableUnder(own, limit) && known(own.limitValue) && own.limitValue <= limit;

// view: a SetupView of the engines. settings: what settings.get() answered when it was built.
// data: from wildernessCheckData(). zone: the zone the run expects of the setup's activity ('in',
// 'approach' or 'task'), null for an activity outside the Wilderness. account: the account the
// engines were handed, and run: the run of the Slayer pass the setup belongs to (its monster), for
// the reading of the table of required items.
// → { faults: { [fault]: count }, problems: [string], counts: { underRule, switchOff, designated,
//     emptyForLimit, leftOut } }
//   riskMissing        the setup of an activity with a zone has no risk, or risk of another zone or
//                      of other settings than those asked for (finding 7)
//   riskWhereNone      a setup of an activity without a zone has risk, or a code RISK_, SKIP_RISK_
//                      or WILDERNESS_BOSS
//   keptNotByOrder     the kept items are not the K the game keeps by this check's keep values
//   figureLeavesOut    the figure is not the sum of this check's known losses of what is worn and
//                      carried outside the kept items (ammunition a weapon fires left out, D20);
//                      RISK_TOTAL does not say it; an item of a loss not known outside them is not
//                      in RISK_NOT_COUNTED, one lost for good not in RISK_GONE_WORN; RISK_TOTAL
//                      stands without RISK_EXCLUDES or RISK_CHECK_GAME; a figure stands where none
//                      can be worked out (D28); with the rule, ammunition with a price has no
//                      RISK_AMMO, an inventory whose grid draws an item with a price no
//                      RISK_INV_TOTAL of the worth of what it draws, and one that draws nothing with
//                      a price a RISK_INV_TOTAL
//   with the rule (risk.active):
//   neverWornWorn      a worn or carried item lost for good (but in a slot a row of required items
//                      locks to it), or of a loss not known whose keep value is above the limit or
//                      not known
//   keptBeyondSetting  more designated items or kept items than the setting keeps; more worn or
//                      carried items over the limit than it keeps, but the weapon that
//                      RISK_WEAPON_UNKEPT names, and an item of a locked slot that RISK_WEAPON_UNKEPT
//                      (or RISK_GONE_WORN) names where no item the account holds of the row's
//                      entries for that slot is wearable and cheap (D26; invariant 8's exemption)
//   unprotectedAbove   an item outside the kept items worth more than the cheapest designated one,
//                      or a designated item outside them
//   withinMargin       one worth more than 80% of it, but the weapon and an item of a locked slot
//                      (invariant 5)
//   weaponOverLimit    with nothing kept (the stage 3b part 1 plan, D1): a weapon that costs more than
//                      the limit to lose is worn where a weapon of the variant's lists found is within
//                      it; or a listed weapon is worn over the limit where another listed one found
//                      costs less to lose (of the first parts of the cells, else of the switches); or,
//                      where no weapon of the lists is found (the review of its built work, finding
//                      1), a weapon over the limit is worn while one the account holds for the same
//                      kind of fighting (fightOf()) may be worn and costs less to lose, or without
//                      RISK_WEAPON_UNKEPT of the role cheapestFill naming it
//   ammoOverLimit      (D2) a stack of AMMO_STACK of what the weapon fires costs more than the limit
//                      where a listed copy of the kind found costs the limit or less
//   with the switch on (risk.on):
//   standInOverLimit   a cell of an inventory (the setup's own or one below it) that a stand-in fills
//                      (the set alternative plan, D7) with an item that is not cheap under the limit
//                      by this check's numbers
//   Of the lists this check reads the names alone, held against the account's sections, a copy
//   that is broken left out, with a shield a row of required items locks no weapon that takes both
//   hands, and of a label that asks for a kind of weapon only weapons of that kind (labelAsks()).
//   It knows nothing of the conditions of a cell.
export function wildernessCheck(view, settings, data, { zone = null, account = null, run = null } = {}) {
  const faults = zeroFaults();
  const problems = [];
  const counts = { underRule: 0, switchOff: 0, designated: 0, emptyForLimit: 0, leftOut: 0 };
  const fault = (name, what) => {
    faults[name] += 1;
    problems.push(`${name}: ${what}`);
  };
  const result = isObject(view?.result) ? view.result : null;
  if (result === null) return { faults, problems, counts };
  const risk = isObject(result.risk) ? result.risk : null;
  const reasons = reasonsIn([result, view.extras]);

  if (zone === null) {
    if (risk !== null) fault('riskWhereNone', `the setup of ${view.activity?.id} says what it risks`);
    for (const code of distinct(reasons.map((entry) => entry.code).filter((code) => RISK_CODE.test(code)))) fault('riskWhereNone', `${code} stands in the setup of ${view.activity?.id}`);
    return { faults, problems, counts };
  }
  const asked = profileOf(settings, view.activity?.id);
  if (risk === null) {
    fault('riskMissing', `the setup of ${view.activity?.id} has no risk`);
    return { faults, problems, counts };
  }
  if (risk.zone !== zone) fault('riskMissing', `the setup of ${view.activity?.id} has the zone ${String(risk.zone)}, expected ${zone}`);
  if (risk.kept !== asked.kept || risk.limit !== asked.limit || risk.on !== asked.on) {
    fault('riskMissing', `the setup of ${view.activity?.id} is for ${risk.kept} kept, ${risk.limit} gp, ${risk.on ? 'on' : 'off'}; asked for ${asked.kept}, ${asked.limit}, ${asked.on ? 'on' : 'off'}`);
  }
  if (result.mode !== 'bank') return { faults, problems, counts };

  // A stand-in of an inventory (a gear switch the bank fills from the page's tables, the set
  // alternative plan's D7): with the switch on it is cheap under the limit by this check's numbers.
  if (risk.on === true) {
    for (const inventory of [...listOf(result.inventories), ...listOf(view.extras)].filter(isObject)) {
      for (const cell of [...listOf(inventory.cells), ...listOf(inventory.overflow)].filter((each) => isObject(each?.standIn))) {
        const own = data.riskOf(cell.standIn.ownedId);
        if (cheapUnder(own, risk.limit)) continue;
        fault('standInOverLimit', `the inventory "${inventory.label}": ${cell.ref?.wikiName} is stood in by ${data.nameOf(cell.standIn.ownedId)}, which costs ${String(own.limitValue)} gp to lose, more than the limit of ${risk.limit} gp`);
      }
    }
  }

  const notes = listOf(result.notes).filter(isObject);
  const noted = (code) => notes.filter((entry) => entry.code === code);
  const has = (code) => noted(code).length > 0;
  const figure = risk.why === null || risk.why === 'off';
  if (!figure) {
    if (risk.total !== null || has('RISK_TOTAL') || listOf(risk.keptItems).length > 0) fault('figureLeavesOut', `why is ${String(risk.why)}, and a figure or kept items stand`);
    return { faults, problems, counts };
  }
  if (data.prices === null) fault('figureLeavesOut', 'a figure stands, and there are no prices to work it out by');
  if (risk.on === false) counts.switchOff += 1;
  const active = risk.active === true;
  if (active) counts.underRule += 1;
  const { kept, limit } = risk;

  // What is worn and carried, with this check's numbers; ammunition a weapon fires is no item here.
  const slots = isObject(result.slots) ? result.slots : {};
  const items = [];
  for (const slot of WORN) {
    const pick = slots[slot]?.pick;
    if (!isObject(pick) || !Number.isInteger(pick.ownedId)) continue;
    const name = data.nameOf(pick.ownedId);
    if (slot === 'ammo' && FIRED.test(name)) {
      const each = data.priceOf(pick.ownedId);
      if (active && each !== null && !listOf(slots.ammo.warnings).some((entry) => entry?.code === 'RISK_AMMO')) fault('figureLeavesOut', `ammo: ${name} has a price, and no RISK_AMMO says it`);
      continue;
    }
    items.push({ place: slot, ownedId: pick.ownedId, name, designated: pick.risk?.designated === true, risk: data.riskOf(pick.ownedId) });
  }
  for (const entry of listOf(result.special).filter((each) => Number.isInteger(each?.ownedId))) {
    items.push({ place: 'special', ownedId: entry.ownedId, name: data.nameOf(entry.ownedId), designated: entry.risk?.designated === true, risk: data.riskOf(entry.ownedId) });
  }
  const keptKeys = new Set(listOf(risk.keptItems).map(keyOf));
  const isKept = (item) => keptKeys.has(keyOf(item));
  const outside = items.filter((item) => !isKept(item));
  const designated = items.filter((item) => item.designated);
  counts.designated += designated.length;
  counts.leftOut += listOf(risk.leftOut).length;
  counts.emptyForLimit += WORN.filter((slot) => slots[slot]?.pick === null && slots[slot]?.reason?.code === 'KEEP_EMPTY' && slots[slot].reason.params?.why === 'riskLimit').length;

  // The kept items are the game's K.
  const game = keptBy(items.map((item) => ({ ...item, keepValue: item.risk.keepValue, loss: item.risk.loss, alwaysLost: item.risk.alwaysLost })), kept).map(keyOf);
  if (game.length !== keptKeys.size || game.some((key) => !keptKeys.has(key))) {
    fault('keptNotByOrder', `the setup keeps ${[...keptKeys].join(', ') || 'nothing'}, the game ${game.join(', ') || 'nothing'}`);
  }

  // The figure, and what it leaves out.
  const total = outside.filter((item) => known(item.risk.loss)).reduce((sum, item) => sum + item.risk.loss, 0);
  if (risk.total !== total) fault('figureLeavesOut', `the figure is ${String(risk.total)}, and what is lost and has a loss comes to ${total}`);
  const totals = noted('RISK_TOTAL');
  if (totals.length !== 1 || totals[0].params?.gp !== total) fault('figureLeavesOut', `RISK_TOTAL says ${totals.map((entry) => entry.params?.gp).join(', ') || 'nothing'}, and the figure is ${total}`);
  if (has('RISK_TOTAL') && !(has('RISK_EXCLUDES') && has('RISK_CHECK_GAME'))) fault('figureLeavesOut', 'RISK_TOTAL stands without RISK_EXCLUDES and RISK_CHECK_GAME');
  const notCounted = noted('RISK_NOT_COUNTED').flatMap((entry) => listOf(entry.params?.items));
  const gone = noted('RISK_GONE_WORN').flatMap((entry) => listOf(entry.params?.items));
  for (const item of outside) {
    if (item.risk.basis === 'gone' && !gone.includes(item.name)) fault('figureLeavesOut', `${item.place}: ${item.name} is lost for good, and RISK_GONE_WORN does not name it`);
    if (item.risk.basis !== 'gone' && !known(item.risk.loss) && !notCounted.includes(item.name)) fault('figureLeavesOut', `${item.place}: ${item.name} has no known loss, and RISK_NOT_COUNTED does not name it`);
  }
  if (active) {
    // What an inventory carries besides: the worth of what its found-only grid draws, each cell the
    // bank fills as the item it is drawn as (what stands in or what a placeholder names, else the
    // other dose or version the bank fills it with, else the wiki's item), price × held. A
    // special-attack weapon the setup carries is the figure's, in the variant's own inventories and
    // in those below them (view.extras) alike: one weapon is carried once.
    const carried = new Set(items.filter((item) => item.place === 'special').map((item) => item.ownedId));
    const carriedNames = listOf(result.special).map((entry) => lower(entry?.ref?.wikiName)).filter(isText);
    const inventories = [...listOf(result.inventories), ...listOf(view.extras)].filter((inventory) => inventory?.annotated === true);
    for (const inventory of inventories) {
      let worth = 0;
      const priced = new Set();
      for (const cell of [...listOf(inventory.cells), ...listOf(inventory.overflow)]) {
        if (!(cell?.held > 0)) continue;
        const as = ['substitute', 'placeholder', 'spare', 'trip'].includes(cell.status) ? cell.chosen : cell.heldAs ?? cell.ref;
        if (!Number.isInteger(as?.id)) continue;
        if (cell.status !== 'spare' && (carried.has(as.id) || [cell.ref?.wikiName, as.wikiName].some((name) => isText(name) && carriedNames.includes(lower(name))))) continue;
        const price = data.priceOf(as.id);
        if (price === null) continue;
        priced.add(as.id);
        worth += price * cell.held;
      }
      const said = listOf(inventory.risk?.notes).filter((entry) => entry?.code === 'RISK_INV_TOTAL');
      if (priced.size > 0 && (said.length !== 1 || said[0].params?.gp !== worth)) fault('figureLeavesOut', `the inventory "${inventory.label}" draws items worth ${worth}, and RISK_INV_TOTAL says ${said.map((entry) => entry.params?.gp).join(', ') || 'nothing'}`);
      if (priced.size === 0 && said.length > 0) fault('figureLeavesOut', `the inventory "${inventory.label}" draws nothing with a price, and RISK_INV_TOTAL stands`);
    }
  }
  if (!active) {
    if (designated.length > 0) fault('keptBeyondSetting', `the switch is off, and ${designated.map((item) => item.name).join(', ')} is meant to be kept`);
    return { faults, problems, counts };
  }

  // A slot a row of required items locks, as this check reads the table: what the account holds of
  // the row's entries for it, and whether one of them is wearable and cheap.
  const lockedTo = (item) => {
    if (item.place === 'special' || slots[item.place]?.reason?.code !== 'REQUIRED') return null;
    return requiredSlotItems({ view, run, account, data: data.required }, item.place);
  };
  const wearable = (own) => wearableUnder(own, limit);
  const cheap = (own) => cheapUnder(own, limit);

  for (const item of items) {
    const held = lockedTo(item);
    if (item.risk.basis === 'gone' && !(held !== null && held.includes(item.ownedId))) fault('neverWornWorn', `${item.place}: ${item.name} is worn, and the wiki says it is lost for good`);
    if (item.risk.basis === 'unknown' && !(known(item.risk.keepValue) && item.risk.keepValue <= limit)) {
      fault('neverWornWorn', `${item.place}: ${item.name} has no known loss, and the game values it at ${String(item.risk.keepValue)}`);
    }
  }

  // At most K over the limit, the excused ones besides.
  if (designated.length > kept) fault('keptBeyondSetting', `${designated.length} items are meant to be kept, and ${kept} are kept`);
  if (keptKeys.size > kept) fault('keptBeyondSetting', `${keptKeys.size} items are among the kept, and ${kept} are kept`);
  // The weapon is named without a role, or with the role cheapest (the stage 3b part 1 plan, D1) or
  // cheapestFill (the review of its built work, finding 1).
  const weaponNamed = noted('RISK_WEAPON_UNKEPT').filter((entry) => entry.params?.role === undefined || ['cheapest', 'cheapestFill'].includes(entry.params?.role)).map((entry) => entry.params?.item);
  const requiredNamed = noted('RISK_WEAPON_UNKEPT').filter((entry) => entry.params?.role === 'required').map((entry) => entry.params?.item);
  const excused = (item) => {
    if (isKept(item)) return false;
    if (item.place === 'weapon') return weaponNamed.includes(item.name);
    if (!requiredNamed.includes(item.name) && !gone.includes(item.name)) return false;
    const held = lockedTo(item);
    return held !== null && !held.some((id) => cheap(data.riskOf(id)));
  };
  const over = items.filter((item) => !(item.risk.limitValue <= limit) && !excused(item));
  if (over.length > kept) fault('keptBeyondSetting', `${over.length} items cost more than ${limit} gp to lose (${over.map((item) => item.name).join(', ')}), and ${kept} are kept`);

  // The weapon and the ammunition against the variant's lists (the stage 3b part 1 plan, 5.1).
  const variant = data.variantOf?.(result.variantId) ?? null;
  if (variant !== null && account !== null) {
    const held = heldBy(account);
    const foundOf = (names) => distinct(names.flatMap((name) => data.idsNamed(name))).filter((id) => held.has(id) && !data.isBroken(id));
    const shieldLocked = slots.shield?.reason?.code === 'REQUIRED';
    const weaponPick = Number.isInteger(slots.weapon?.pick?.ownedId) ? slots.weapon.pick.ownedId : null;
    // Where the labels ask for a kind of weapon, the listed weapons found of that kind; where none
    // found is of it, the app wears what else the label asks for, which this check cannot tell, and
    // it says nothing of the weapon.
    const asks = labelAsks(variant);
    const lists = ['weapon', 'twoHanded'];
    const usable = (id) => wearable(data.riskOf(id)) && !(shieldLocked && data.gearOf(id)?.isTwoHanded === true) && (asks === null || asks(data.gearOf(id)));
    const anyAsked = asks === null || foundOf(namesIn(variant, lists)).some((id) => asks(data.gearOf(id)));
    if (kept === 0 && weaponPick !== null && anyAsked) {
      const first = foundOf(namesIn(variant, lists, 'first')).filter(usable);
      const later = foundOf(namesIn(variant, lists, 'later')).filter(usable);
      const own = data.riskOf(weaponPick);
      const shown = (ids) => ids.map((id) => data.nameOf(id)).join(', ');
      if (!cheap(own)) {
        const within = distinct([...first, ...later]).filter((id) => cheap(data.riskOf(id)));
        const pool = first.length > 0 ? first : later;
        const less = pool.includes(weaponPick) ? pool.filter((id) => known(data.riskOf(id).loss) && data.riskOf(id).loss < own.loss) : [];
        if (within.length > 0) fault('weaponOverLimit', `weapon: ${data.nameOf(weaponPick)} costs ${String(own.limitValue)} gp to lose with nothing kept, and ${shown(within)} of the lists found costs ${limit} gp or less`);
        else if (less.length > 0) fault('weaponOverLimit', `weapon: ${data.nameOf(weaponPick)} costs ${String(own.loss)} gp to lose with nothing kept, and ${shown(less)} of the lists found costs less`);
      }
    }
    // No weapon of the lists found that may be worn, and the weapon over the limit: a fill, which must
    // be the one of least loss of its kind of fighting (finding 1). A weapon a row of required items
    // locks is the row's. Where the labels ask for a kind of weapon and none found is of it, the app
    // walks the lists without them (as above), so every listed weapon found counts here: the void bank
    // of the set alternative plan wears the Toxic blowpipe of Vorkath's "Ranged (crossbow)" without a
    // crossbow, a listed weapon and no fill.
    const listedHeld = foundOf(namesIn(variant, lists)).filter((id) => (anyAsked ? usable(id) : wearable(data.riskOf(id)) && !(shieldLocked && data.gearOf(id)?.isTwoHanded === true)));
    if (kept === 0 && weaponPick !== null && listedHeld.length === 0 && slots.weapon?.reason?.code !== 'REQUIRED' && !cheap(data.riskOf(weaponPick))) {
      const own = data.riskOf(weaponPick);
      const fight = fightOf(data.gearOf(weaponPick));
      const less = [...held].filter((id) => id !== weaponPick && !data.isBroken(id) && fight !== null && fightOf(data.gearOf(id)) === fight && usable(id)
        && known(data.riskOf(id).loss) && known(own.loss) && data.riskOf(id).loss < own.loss);
      if (less.length > 0) fault('weaponOverLimit', `weapon: ${data.nameOf(weaponPick)} costs ${String(own.loss)} gp to lose with nothing kept and no weapon of the lists found, and ${less.map((id) => data.nameOf(id)).join(', ')} found for the same fighting costs less`);
      const named = noted('RISK_WEAPON_UNKEPT').some((entry) => entry.params?.role === 'cheapestFill' && entry.params?.item === data.nameOf(weaponPick));
      if (!named) fault('weaponOverLimit', `weapon: ${data.nameOf(weaponPick)} is worn over the limit with nothing kept and no weapon of the lists found, and no RISK_WEAPON_UNKEPT of the role cheapestFill names it`);
    }
    const fires = weaponPick === null ? null : firedBy(data.gearOf(weaponPick));
    const ammoPick = Number.isInteger(slots.ammo?.pick?.ownedId) ? slots.ammo.pick.ownedId : null;
    if (fires !== null && ammoPick !== null && kindOfAmmo(data.nameOf(ammoPick)) === fires) {
      const each = data.priceOf(ammoPick);
      if (each !== null && each * AMMO_STACK > limit) {
        const within = foundOf(namesIn(variant, ['ammo'])).filter((id) => kindOfAmmo(data.nameOf(id)) === fires && data.priceOf(id) !== null && data.priceOf(id) * AMMO_STACK <= limit);
        if (within.length > 0) {
          fault('ammoOverLimit', `ammo: ${AMMO_STACK} of ${data.nameOf(ammoPick)} cost ${each * AMMO_STACK} gp, more than ${limit} gp, and ${within.map((id) => data.nameOf(id)).join(', ')} of the list found costs ${limit} gp or less for ${AMMO_STACK}`);
        }
      }
    }
  }

  // Nothing outside the kept items is worth as much as, or nearly as much as, a designated one.
  const floor = Math.min(...designated.map((item) => item.risk.keepValue).filter(known));
  for (const item of outside) {
    if (item.designated) {
      fault('unprotectedAbove', `${item.place}: ${item.name} is meant to be kept, and the game does not keep it`);
      continue;
    }
    if (!known(item.risk.keepValue)) continue;
    if (item.risk.keepValue > floor) fault('unprotectedAbove', `${item.place}: ${item.name} is worth ${item.risk.keepValue}, more than the cheapest item meant to be kept (${floor})`);
    else if (item.risk.keepValue * WILDERNESS_ORDER_MARGIN > floor && item.place !== 'weapon' && lockedTo(item) === null) {
      fault('withinMargin', `${item.place}: ${item.name} is worth ${item.risk.keepValue}, nearly as much as the cheapest item meant to be kept (${floor})`);
    }
  }
  return { faults, problems, counts };
}

// --- The golden table --------------------------------------------------------------------------

// Three setups of W Appendix B worked out by the simulation and checked by hand against W§5.4, held
// on the saved data (the plan's D22): the picks of every worn slot by the held item's name (null
// for an empty slot) and the slots whose pick is designated, at the default settings, the switch
// on, in "From my bank", for the account "Test Main" with the bank of the line.
// - Vet'ion, mid bank, "Melee" (W§5.4, the first of the three results in full): the whip, the
//   Dragon defender (+6 strength bonus over the Unholy book) and the Barrows gloves (+6 over the
//   Combat bracelet) are kept; the other slots hold the best-ranked found item at 25,000 gp or less.
//   The Holy blessing stands in the ammunition slot as in column R (counted since the plan's D20).
// - Callisto, mid bank, "Magic" (the second): the Trident of the Seas, the Occult necklace (+5%
//   magic damage over the Amulet of glory) and Ahrim's robetop (+1% over the Black d'hide body).
//   Since the review of the built work (finding 11) the head and the legs are empty: the Proselyte
//   sallet and the Black d'hide chaps of W§5.4 lower the magic attack, and fill no slot under the
//   limit of a magic setup.
// - Calvar'ion, late bank, "Melee" (the third): the Scythe of Vitur, the Ultor ring (+12 strength
//   bonus over an empty slot) and the Torva full helm (+8); the Salve amulet(ei) and Rada's
//   blessing 4 are worn, five slots are empty for the limit.
export const WILDERNESS_GOLDEN = Object.freeze([
  {
    name: "Vet'ion, mid bank, Melee",
    activityId: 'boss:vetion',
    bank: 'mid',
    variant: 'Melee',
    picks: {
      weapon: 'Abyssal whip', shield: 'Dragon defender', head: 'Proselyte sallet', cape: 'Ardougne cloak 2', neck: 'Salve amulet(ei)', ammo: 'Holy blessing',
      body: "Black d'hide body", legs: "Black d'hide chaps", hands: 'Barrows gloves', feet: 'Rune boots', ring: "Explorer's ring 2",
    },
    keepers: ['weapon', 'shield', 'hands'],
  },
  {
    name: 'Callisto, mid bank, Magic',
    activityId: 'boss:callisto',
    bank: 'mid',
    variant: 'Magic',
    picks: {
      weapon: 'Trident of the Seas (full)', shield: 'Unholy book', head: null, cape: 'Saradomin cape', neck: 'Occult necklace', ammo: 'Holy blessing',
      body: "Ahrim's robetop", legs: null, hands: 'Combat bracelet(1)', feet: 'Mystic boots', ring: "Explorer's ring 2",
    },
    keepers: ['weapon', 'neck', 'body'],
  },
  {
    name: "Calvar'ion, late bank, Melee",
    activityId: 'boss:calvarion',
    bank: 'late',
    variant: 'Melee',
    picks: {
      weapon: 'Scythe of Vitur', shield: null, head: 'Torva full helm', cape: null, neck: 'Salve amulet(ei)', ammo: "Rada's blessing 4",
      body: null, legs: null, hands: null, feet: null, ring: 'Ultor ring',
    },
    keepers: ['weapon', 'head', 'ring'],
  },
].map((line) => Object.freeze({ ...line, picks: Object.freeze({ ...line.picks }), keepers: Object.freeze([...line.keepers]) })));

// line: a line of WILDERNESS_GOLDEN. view: the SetupView of its setup, or null. → [string]: what
// differs, one line per slot and one for the keepers; [] where the setup is the line's.
export function goldenProblems(line, view) {
  const result = view?.result;
  if (!isObject(result) || result.mode !== 'bank' || !isObject(result.slots)) return [`golden: ${line.name}: no setup in bank mode`];
  const problems = [];
  for (const slot of WORN) {
    const pick = result.slots[slot]?.pick;
    const name = isObject(pick) ? pick.name : null;
    if (name !== line.picks[slot]) problems.push(`golden: ${line.name}: ${slot} holds ${name ?? 'nothing'}, the table ${line.picks[slot] ?? 'nothing'}`);
  }
  const designated = WORN.filter((slot) => result.slots[slot]?.pick?.risk?.designated === true);
  if (designated.join(',') !== WORN.filter((slot) => line.keepers.includes(slot)).join(',')) {
    problems.push(`golden: ${line.name}: ${designated.join(', ') || 'nothing'} is meant to be kept, the table ${line.keepers.join(', ')}`);
  }
  return problems;
}

// --- The pass ----------------------------------------------------------------------------------

// engines: the app's engines over the seeded cache of the dry run. store: { set(account) }, which
// makes an account the one the engines' store hands out (and no other). settings: { get(),
// set(patch) }, the settings the engines read; the pass sets the setup mode and the three
// Wilderness settings before each setup and leaves the defaults behind. options:
//   runs        from wildernessRuns()
//   outside     activity ids outside the Wilderness (the bosses without a zone), whose setups are
//               held to riskWhereNone: the default variant, at the default settings, in both modes
//   data        from wildernessCheckData()
//   bankName    the synthetic bank of every account of the pass
//   at          when the accounts were synced
//   requests    () → the requests the datasets attempted so far
//   pairs       the settings of the default variant (WILDERNESS_SETTINGS)
//   golden      whether the golden table is run (true by default)
// → { stats, problems }: stats.wilderness of dryRunReport(), and one line per fault, for a log.
// Per activity of a run (a boss; a task's own activity and every choice it offers): every variant
// at the default settings with the switch on and off in "From my bank", and in "Recommended
// (wiki)"; the default variant at every entry of `pairs` in "From my bank".
export async function measureWildernessPass(engines, store, settings, options = {}) {
  const { runs = [], outside = [], data, bankName, at = Date.now(), requests = () => 0, pairs = WILDERNESS_SETTINGS, golden = true } = options;
  const started = performance.now();
  const problems = [];
  const faults = zeroFaults();
  const counts = { underRule: 0, switchOff: 0, designated: 0, emptyForLimit: 0, leftOut: 0 };
  let setups = 0;
  let outsideSetups = 0;
  let noSetup = 0;
  let slowestSetup = 0;

  const use = (mode, { kept, limit, on }, activityId) => settings.set({
    setupMode: mode, wildernessKept: kept, wildernessLimit: limit, wildernessRiskOff: on ? [] : [activityId],
  });
  const defaults = { ...WILDERNESS_DEFAULTS, on: true };
  // One call into the engines; one that throws is the fault `threw` and answers null.
  const ask = async (where, work, timed = false) => {
    const from = performance.now();
    try {
      return await work();
    } catch (error) {
      faults.threw += 1;
      problems.push(`${where}: threw: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    } finally {
      if (timed) slowestSetup = Math.max(slowestSetup, performance.now() - from);
    }
  };
  const check = (view, where, zone, account) => {
    const checked = wildernessCheck(view, settings.get(), data, { zone, account });
    for (const fault of WILDERNESS_FAULTS) faults[fault] += checked.faults[fault];
    for (const key of Object.keys(counts)) counts[key] += checked.counts[key];
    problems.push(...checked.problems.map((line) => `${where}: ${line}`));
  };
  // One setup of an activity, built and checked.
  const setupOf = async (account, activityId, variantId, mode, pair, zone) => {
    await use(mode, pair, activityId);
    const where = `${activityId} ${variantId ?? 'as shown'} ${mode} ${pair.kept}/${pair.limit}/${pair.on ? 'on' : 'off'}`;
    const view = await ask(where, () => engines.setup(account.id, { activityId, variantId, onTask: false, monster: null }), true);
    if (view?.result) {
      if (zone === null) outsideSetups += 1;
      else setups += 1;
      check(view, where, zone, account);
    }
    return view;
  };

  for (const run of listOf(runs)) {
    const account = wildernessAccount(bankName, at, run);
    store.set(account);
    let activities = [];
    if (run.kind === 'boss') activities = [{ id: run.activityId, zone: run.zone }];
    else {
      const task = (await ask(`task "${run.label}"`, () => engines.slayer(account.id)))?.task ?? null;
      const offered = isText(task?.activityId) ? distinct([task.activityId, ...listOf(task.choices).map((choice) => choice?.activityId).filter(isText)]) : [];
      activities = offered.map((id) => ({ id, zone: data.bossZone(id) ?? TASK_ZONE }));
    }
    let own = activities.length > 0;
    for (const [place, activity] of activities.entries()) {
      const first = await setupOf(account, activity.id, null, MODES[0], defaults, activity.zone);
      if (place === 0 && !first?.result) own = false;
      for (const variantId of listOf(first?.variants).map((variant) => variant.id)) {
        await setupOf(account, activity.id, variantId, MODES[0], defaults, activity.zone);
        await setupOf(account, activity.id, variantId, MODES[0], { ...defaults, on: false }, activity.zone);
        await setupOf(account, activity.id, variantId, MODES[1], defaults, activity.zone);
      }
      if (first?.result) for (const pair of pairs) await setupOf(account, activity.id, null, MODES[0], pair, activity.zone);
    }
    if (!own) {
      noSetup += 1;
      problems.push(`${run.kind} "${run.label}": no setup`);
    }
  }

  // Outside the Wilderness: no risk, and no code of it.
  if (listOf(outside).length > 0) {
    const account = wildernessAccount(bankName, at, { kind: 'boss' });
    store.set(account);
    for (const activityId of listOf(outside).filter(isText)) {
      for (const mode of MODES) await setupOf(account, activityId, null, mode, defaults, null);
    }
  }

  // The golden table, each line for the account of its own bank.
  let goldenChecked = 0;
  if (golden) {
    for (const line of WILDERNESS_GOLDEN) {
      const account = wildernessAccount(line.bank, at, { kind: 'boss' });
      store.set(account);
      await use(MODES[0], defaults, line.activityId);
      const shown = await ask(`golden ${line.name}`, () => engines.setup(account.id, { activityId: line.activityId, variantId: null, onTask: false, monster: null }));
      const variant = listOf(shown?.variants).find((each) => each?.label === line.variant) ?? null;
      const view = variant === null ? null : await ask(`golden ${line.name}`, () => engines.setup(account.id, { activityId: line.activityId, variantId: variant.id, onTask: false, monster: null }));
      goldenChecked += 1;
      const differ = goldenProblems(line, view);
      if (differ.length > 0) faults.golden += 1;
      problems.push(...differ);
    }
  }
  await use(MODES[0], defaults, null);

  const stats = {
    runs: listOf(runs).length,
    noSetup,
    setups,
    outside: outsideSetups,
    ...counts,
    faults,
    golden: { checked: goldenChecked },
    requests: requests(),
    ms: { slowestSetup, pass: performance.now() - started },
  };
  return { stats, problems };
}

// --- The report and the verdict ----------------------------------------------------------------

// wilderness: stats.wilderness. line(label, value): the report's own line writer. Every line begins
// "wilderness".
export function wildernessReportLines(wilderness, line) {
  line('wilderness runs', wilderness.runs);
  line('wilderness runs without a setup', wilderness.noSetup);
  line('wilderness setups checked', wilderness.setups);
  line('wilderness setups under the rule', wilderness.underRule);
  line('wilderness setups with the switch off', wilderness.switchOff);
  line('wilderness setups outside the Wilderness checked', wilderness.outside);
  line('wilderness designated keepers', wilderness.designated);
  line('wilderness slots empty for the limit', wilderness.emptyForLimit);
  line('wilderness special weapons left out', wilderness.leftOut);
  for (const fault of WILDERNESS_FAULTS) line(`wilderness ${REPORT_LABELS[fault]}`, wilderness.faults?.[fault]);
  line('wilderness golden lines checked', wilderness.golden?.checked);
  line('wilderness requests attempted', wilderness.requests);
  line('wilderness ms slowest setup', wilderness.ms?.slowestSetup);
  line('wilderness ms the pass', wilderness.ms?.pass);
}

// → why the Wilderness pass fails, one line per reason; [] for a pass that is sound.
export function wildernessVerdict(wilderness) {
  const why = [];
  const said = (count, words) => {
    if (count > 0) why.push(`the Wilderness pass: ${plural(count, words)}`);
  };
  said(wilderness.noSetup ?? 0, ['run has no setup', 'runs have no setup']);
  for (const fault of WILDERNESS_FAULTS) said(wilderness.faults?.[fault] ?? 0, FAULT_LABELS[fault]);
  if ((wilderness.golden?.checked ?? 0) === 0) why.push('the Wilderness pass: no golden line was checked');
  said(wilderness.requests ?? 0, ['request was attempted', 'requests were attempted']);
  const ms = wilderness.ms?.slowestSetup;
  if (typeof ms !== 'number' || !Number.isFinite(ms)) why.push('the Wilderness pass: the slowest setup was not measured');
  else if (ms > WILDERNESS_BUDGETS_MS.slowestSetup) why.push(`the Wilderness pass: the slowest setup took ${Number.isInteger(ms) ? ms : ms.toFixed(1)} ms, the budget is ${WILDERNESS_BUDGETS_MS.slowestSetup}`);
  return why;
}
