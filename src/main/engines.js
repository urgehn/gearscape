// Engines: turn an account snapshot plus the wiki datasets into the view models the renderer
// shows. That is the Bank view (owned gear grouped by slot), the boss list (one readiness row
// per boss of the boss table) and the setup of one boss. The pure modules under src/shared do
// the work; this file decides when it has to be done again.
//
// Results are cached, because a view asks again on every account or data event:
//  - what hangs on the datasets alone (item index, catalogue of bosses, …) by their fetch times;
//  - what hangs on the account as well (the rows of the list, the setups) by a digest of the
//    account data that is read, for the last account asked about.
// A build of either kind yields to the event loop between bosses, and calls that need the same
// build while it runs wait for that one.

import { createHash } from 'node:crypto';
import { sectionValue } from '../shared/account.js';
import { parseBossPage } from '../shared/bosses/bossPage.js';
import { buildCatalogue } from '../shared/bosses/catalogue.js';
import { parseLadder } from '../shared/bosses/ladder.js';
import { bossOnTask, canBeTask } from '../shared/bosses/onTask.js';
import { buildReadiness, killCount, sortReadiness } from '../shared/bosses/readiness.js';
import { buildItemIndex } from '../shared/items/index.js';
import { buildOwnedPool } from '../shared/items/owned.js';
import { resolveItemSets } from '../shared/items/ownership.js';
import { buildWikiItemIndex, resolveGroups, resolveName } from '../shared/items/wikiIndex.js';
import { buildSetup, checkSetup, defaultVariantId, listsTaskOnly, otherInventories, summariseVariants } from '../shared/setup/buildSetup.js';
import { buildConditionIndex } from '../shared/setup/conditions.js';
import { createSetupContext } from '../shared/setup/context.js';
import { buildWeaponOrder, resolveStaffOrder } from '../shared/setup/fill.js';
import { buildClassIndex, checkInventory } from '../shared/setup/inventory.js';
import { parsePage } from '../shared/setup/page.js';
import { buildRequiredIndex } from '../shared/setup/required.js';
import { buildTaskLookups } from '../shared/slayer/taskName.js';

// The slot names of equipment.json, in the order the gear grid shows them.
export const SLOT_ORDER = Object.freeze([
  'weapon', 'shield', 'head', 'cape', 'neck', 'ammo', 'body', 'legs', 'hands', 'feet', 'ring',
]);

// The sections whose items the Bank view lists, in the order their sources are shown: the
// three containers, then storage (seed vault, looting bag and the like).
const ITEM_SECTIONS = ['bank', 'inventory', 'equipment', 'storage'];
const DATASET_NAMES = ['equipment', 'aliases', 'mapping', 'prices'];

// The datasets the boss list is built from. Their fetch times are the key of everything that
// hangs on the datasets alone.
const LIST_DATASETS = [
  'equipment', 'aliases', 'mapping', 'item-index', 'gear-tables', 'monsters', 'boss-pages', 'money-making', 'combat-achievements',
];
// A setup also shows prices. They change every few minutes and decide nothing in the list.
const SETUP_DATASETS = [...LIST_DATASETS, 'prices'];

// The sections whose values the boss list and the setups read (see accountDataKey).
const DATA_SECTIONS = [
  'skills', 'quests', 'diaries', 'ca', 'slayer', 'activities', 'rlKillcount', 'rlPersonalBest', 'bank', 'inventory', 'equipment', 'storage',
];
const SETUP_MODES = ['bank', 'recommended'];
const BOSS_PREFIX = 'boss:';

// Without equipment data nothing is known to be gear. The pool is still run
// against this, because GP and "which containers are known" need no item data.
const NO_ITEMS = buildItemIndex(null, null);

const fetchedAt = (entry) => entry?.fetchedAt ?? null;
const listOf = (value) => (Array.isArray(value) ? value : []);
const messageOf = (error) => (error instanceof Error ? error.message : String(error));
// A later turn of the event loop: whatever waits there (an IPC call, a paint) gets its turn.
const nextTurn = () => new Promise((resolve) => {
  setImmediate(resolve);
});

// The key of a boss in the boss table, from the id of its activity; null for any other id.
const bossKeyOf = (activityId) =>
  (typeof activityId === 'string' && activityId.startsWith(BOSS_PREFIX) ? activityId.slice(BOSS_PREFIX.length) : null);

// For JSON.stringify: writes the keys of every object in one order, so that two values with
// the same content give the same text whatever order their keys were set in.
const sortedKeys = (_key, value) =>
  (value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
    : value);

// The store hands out the same account object until the account changes, so the digest of an
// account is worked out once per revision.
const dataKeys = new WeakMap();

// → a digest of what the boss list and the setups read from an account: its id, the values of
// the sections of DATA_SECTIONS, the manual entries, and the time and source of the bank,
// which both views show. The times of the other sections are left out on purpose. While a
// player is logged in, every sync cycle stores skills, quests and the Slayer task again under
// a new time and so raises the revision; keyed by the revision, all rows would be built again
// three times a minute although nothing they say has changed.
export function accountDataKey(account) {
  const isAccount = account !== null && typeof account === 'object';
  if (isAccount && dataKeys.has(account)) return dataKeys.get(account);

  const bank = account?.sections?.bank;
  const parts = [
    account?.id ?? null,
    DATA_SECTIONS.map((name) => sectionValue(account, name)),
    account?.manual ?? null,
    bank?.at ?? null,
    bank?.source ?? null,
  ];
  const key = createHash('sha256').update(JSON.stringify(parts, sortedKeys)).digest('hex');
  if (isAccount) dataKeys.set(account, key);
  return key;
}

// A cache of one value. get(key, input) answers with the value built for that key; a call
// that arrives while the value for its key is being built waits for that build instead of
// starting another. A build that fails is not kept: the next call tries again.
function latestBuild(build) {
  let done = null; // { key, value }
  let flying = null; // { key, promise }: the build under way

  return function get(key, input) {
    if (done?.key === key) return Promise.resolve(done.value);
    if (flying?.key !== key) {
      const slot = { key, promise: null };
      slot.promise = build(input)
        .then((value) => {
          done = { key, value };
          return value;
        })
        .finally(() => {
          if (flying === slot) flying = null;
        });
      flying = slot;
    }
    return flying.promise;
  };
}

// Most valuable first; an item without a price cannot be ranked and goes last.
// `key` is the lower-case name, so ties are in name order whatever the case.
function byPriceThenName(a, b) {
  if (a.price !== b.price) {
    if (a.price === null) return 1;
    if (b.price === null) return -1;
    return b.price - a.price;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function groupBySlot(families) {
  const bySlot = new Map(SLOT_ORDER.map((slot) => [slot, []]));
  for (const family of families) {
    if (!bySlot.has(family.slot)) bySlot.set(family.slot, []);
    bySlot.get(family.slot).push(family);
  }
  // A slot a future game update adds is shown rather than dropped.
  const added = [...bySlot.keys()].filter((slot) => !SLOT_ORDER.includes(slot)).sort();
  return [...SLOT_ORDER, ...added].map((slot) => ({ slot, items: bySlot.get(slot).sort(byPriceThenName) }));
}

// Where each known container came from and when it was captured. A container
// counts as known by the same rule the owned pool uses: it has an item list.
// Storage is listed so that its items have a source and an age on the page too;
// whether the pool is complete does not depend on it.
function containerSources(account) {
  return ITEM_SECTIONS.filter((name) => Array.isArray(account.sections[name]?.value?.items)).map((name) => ({
    section: name,
    source: account.sections[name].source,
    at: account.sections[name].at,
  }));
}

// The two weapon lists of every gear table of the gear-tables dataset, as the bucket holds
// them: what the wiki's own order of weapons is counted over.
function weaponListsOf(gearTables) {
  const pages = gearTables?.pages ?? {};
  return listOf(gearTables?.order)
    .flatMap((title) => (Object.hasOwn(pages, title) ? listOf(pages[title]?.tables) : []))
    .map((table) => ({ weapon: table?.slots?.weapon, twoHanded: table?.slots?.['2h'] }));
}

// datasets: the dataset registry. store: the account store. settings: the settings store.
// tables: the curated tables (boss table, wiki groups, item conditions, task aliases and the rest), handed in
// by the main entry, which is the one module that imports them. yieldImpl: () → a promise
// that resolves on a later turn of the event loop.
// → { bank, bosses, setup, chooseVariant, warm, selfCheck }
export function createEngines({ datasets, store, settings, tables, yieldImpl = nextTurn }) {
  const curated = tables ?? {};
  let indexCache = null; // { equipmentAt, aliasesAt, index }
  let viewCache = null; // { key, view }: the last bank view, which is the active account's

  // Building the index walks every equipment row, so it is kept until new
  // equipment data or a new alias file arrives.
  function indexFor(equipment, aliases) {
    const equipmentAt = equipment.fetchedAt;
    const aliasesAt = fetchedAt(aliases);
    if (!indexCache || indexCache.equipmentAt !== equipmentAt || indexCache.aliasesAt !== aliasesAt) {
      indexCache = { equipmentAt, aliasesAt, index: buildItemIndex(equipment.value, aliases?.value ?? null) };
    }
    return indexCache.index;
  }

  function bankView(account, { equipment, aliases, mapping, prices }) {
    const base = { accountId: account.id, sources: containerSources(account), pricesAt: fetchedAt(prices) };
    if (!equipment) {
      const { gp, complete } = buildOwnedPool(account, NO_ITEMS, {});
      return {
        ...base,
        gp,
        complete,
        // Unknown, not zero: what is gear and what it is worth cannot be told yet.
        totalValue: null,
        notGearCount: null,
        unpricedCount: null,
        slots: SLOT_ORDER.map((slot) => ({ slot, items: [] })),
        dataAt: null,
      };
    }
    const pool = buildOwnedPool(account, indexFor(equipment, aliases), {
      mapping: mapping?.value ?? null,
      prices: prices?.value ?? null,
    });
    return {
      ...base,
      gp: pool.gp,
      complete: pool.complete,
      // null while the price data is missing: the pool does not pass GP alone off as the total.
      totalValue: pool.totalValue,
      notGearCount: pool.notGear.count,
      unpricedCount: pool.unpriced.count,
      slots: groupBySlot(pool.families),
      dataAt: equipment.fetchedAt,
    };
  }

  // Asked every time: the registry answers from memory and is the one that
  // decides when a dataset is stale and has to be fetched again. A stale
  // copy comes back at once while the registry fetches a new one; the
  // data-status event that follows makes the view ask again.
  // → { [name]: { value, fetchedAt } | null }
  async function read(names) {
    const entries = await Promise.all(names.map((name) => datasets.get(name)));
    return Object.fromEntries(names.map((name, i) => [name, entries[i]]));
  }

  async function bank(accountId) {
    const account = store.get(accountId);
    if (!account) return null;

    const data = await read(DATASET_NAMES);

    // The view depends on nothing but the account and the four datasets, and
    // each of those changes its revision or fetch time when its content does.
    // The fetch time in the key is what turns that second call into a new view.
    const key = JSON.stringify([account.id, account.revision, ...DATASET_NAMES.map((name) => fetchedAt(data[name]))]);
    if (viewCache?.key !== key) viewCache = { key, view: bankView(account, data) };
    return viewCache.view;
  }

  // A boss that could not be built: said once in the log, and kept for the list's count and
  // for selfCheck.
  function failure(key, error) {
    const message = messageOf(error);
    console.error(`Could not build the boss row ${key}:`, message);
    return { key, message };
  }
  const failureLine = ({ key, message }) => `${key}: the row could not be built: ${message}`;

  // The parsed pages of one copy of the gear tables, by title. Parsing reads no other dataset,
  // so they outlive a new item index.
  let parsedPages = { at: null, byTitle: new Map() };

  // gear: the gear-tables entry of the registry. → (title) → ParsedPage | null (no such page)
  function pagesOf(gear) {
    if (parsedPages.at !== gear.fetchedAt) parsedPages = { at: gear.fetchedAt, byTitle: new Map() };
    const { byTitle } = parsedPages;
    const entries = gear.value?.pages ?? {};
    return (title) => {
      if (!byTitle.has(title)) byTitle.set(title, Object.hasOwn(entries, title) ? parsePage(entries[title]) : null);
      return byTitle.get(title);
    };
  }

  // What hangs on the datasets alone: the lookups every setup needs and the catalogue of
  // bosses. A dataset that has no copy is null in `data`; what it would have said is left out
  // (no setups without gear tables or equipment data, no requirements without the Boss page),
  // never guessed, and nothing here throws for it.
  // → { index, groups, conditionIndex, classIndex, requiredIndex, sets, staffOrder, weaponOrder, monsters, taskLookups,
  //     bosses: Map<bossKey, BossEntry>, failed: [{ key, message }] }
  async function buildShared(data) {
    const valueOf = (name) => data[name]?.value ?? null;
    const equipment = valueOf('equipment');
    const gear = data['gear-tables'];
    const monsters = valueOf('monsters');
    const bossPages = valueOf('boss-pages');

    // Without the item-index dataset the index is a partial one: gear still resolves by its
    // equipment name, item pages do not.
    const index = buildWikiItemIndex({
      itemRows: valueOf('item-index')?.rows ?? null,
      equipment,
      aliases: valueOf('aliases'),
      mapping: valueOf('mapping'),
    });
    const groups = resolveGroups(curated.wikiGroups, equipment, curated.itemEquivalents);
    const conditionIndex = buildConditionIndex(curated.itemConditions, index);
    const classIndex = buildClassIndex(curated.consumableClasses, index);
    const lookups = {
      index,
      groups,
      conditionIndex,
      classIndex,
      // What a Slayer task asks of a setup, as item ids. A table that is missing reads as one
      // without rows; a row whose items the data at hand does not hold is left out.
      requiredIndex: buildRequiredIndex(curated.slayerRequiredItems ?? null, { index, classIndex, conditionIndex }),
      sets: resolveItemSets(curated.itemSets, index),
      staffOrder: resolveStaffOrder(curated.poweredStaffOrder, index),
    };

    await yieldImpl();
    // A name of a weapon list counts as a weapon when it is one item; a group is none. The
    // items that only count as it (the corrupted bow for the Bow of Faerdhinen) are compared
    // as that weapon.
    const weaponOrder = buildWeaponOrder(weaponListsOf(gear?.value), (wikiName) => {
      const ref = resolveName(index, groups, wikiName, 'weapon');
      if (ref.kind !== 'item') return [];
      return { ids: ref.itemIds.filter((id) => !ref.alsoIds.includes(id)), also: ref.alsoIds };
    });
    await yieldImpl();

    const sources = {
      // Without equipment data no wiki name is known to be gear, so no setup can be built.
      pages: gear && equipment ? pagesOf(gear) : null,
      monsters: monsters?.rows ?? null,
      bossPage: bossPages ? parseBossPage(bossPages.boss?.content) : null,
      ladder: bossPages ? parseLadder(bossPages.ladder?.content) : null,
      moneyMaking: valueOf('money-making'),
      combatAchievements: valueOf('combat-achievements')?.tasks ?? null,
      env: { index, groups, conditionIndex, variantRules: curated.variantRules ?? null, categories: listOf(monsters?.categories) },
    };
    await yieldImpl();

    // One row of the boss table at a time: a row that throws costs that boss alone, and the
    // event loop gets its turn after each.
    const bosses = new Map();
    const failed = [];
    for (const [i, row] of listOf(curated.bossKeys?.rows).entries()) {
      try {
        const [entry] = buildCatalogue({ ...sources, bossKeys: { rows: [row] } }).bosses;
        if (!entry) throw new Error('the table row names no boss');
        bosses.set(entry.key, entry);
      } catch (error) {
        failed.push(failure(typeof row?.key === 'string' && row.key !== '' ? row.key : `row ${i + 1}`, error));
      }
      await yieldImpl();
    }

    // How a Slayer task is read: as a boss task of the boss table, or through the alias table as
    // a category of the monster data. Without that dataset the boss tasks are all that is known.
    const taskLookups = buildTaskLookups({
      bossKeys: curated.bossKeys,
      categories: listOf(monsters?.categories),
      aliases: curated.slayerTaskAliases ?? null,
    });

    return { ...lookups, weaponOrder, monsters: listOf(monsters?.rows), taskLookups, bosses, failed };
  }

  // What hangs on the account as well: its setup context and, for every boss, the task
  // context, the summaries of its variants and its row of the list. The context holds no
  // prices: nothing here reads them, and a setup is given the prices of its own moment.
  // → { ctx, bosses: Map<bossKey, { entry, call, summaries, onTaskSummaries }>, rows, failed, list, setups }
  //   call: the SetupCall of the boss without a variant; its task context is the account's own.
  //   onTaskSummaries: the summaries with the task switched on, made when a setup first asks.
  async function buildAccount({ account, shared }) {
    const { index, groups, conditionIndex, classIndex, requiredIndex, sets, staffOrder, weaponOrder, monsters } = shared;
    const ctx = createSetupContext({ account, index, groups, conditionIndex, classIndex, requiredIndex, weaponOrder, staffOrder, sets, prices: null, monsters });
    const slayer = sectionValue(account, 'slayer');
    const kcOf = (key) => (shared.bosses.has(key) ? killCount(shared.bosses.get(key), account) : null);

    const bosses = new Map();
    const rows = [];
    const failed = [...shared.failed];
    for (const entry of shared.bosses.values()) {
      try {
        const call = { activity: entry.activity, variant: null, taskCtx: bossOnTask(entry, slayer, shared.taskLookups), kcOf, wilderness: false };
        const summaries = entry.activity ? summariseVariants(ctx, call) : null;
        rows.push({
          ...buildReadiness(entry, ctx, call, summaries),
          key: entry.key,
          name: entry.name,
          wikiPage: entry.wikiPage,
          strategyPage: entry.strategyPage,
          activityId: `${BOSS_PREFIX}${entry.key}`,
          hasSetup: entry.activity !== null,
        });
        bosses.set(entry.key, { entry, call, summaries, onTaskSummaries: null });
      } catch (error) {
        failed.push(failure(entry.key, error));
      }
      await yieldImpl();
    }

    return {
      ctx,
      bosses,
      rows: sortReadiness(rows),
      failed,
      list: null, // { mode, view }: the finished list view
      setups: { pricesAt: null, built: new Map() }, // the setups built with the prices of one fetch
    };
  }

  const sharedBuild = latestBuild(buildShared);
  const accountBuild = latestBuild(buildAccount);

  // data: what read() gave for LIST_DATASETS, or for more. → the build of what hangs on those
  // datasets, kept until one of them has a new copy.
  const sharedKeyOf = (data) => JSON.stringify(LIST_DATASETS.map((name) => fetchedAt(data[name])));
  const sharedFor = (data) => sharedBuild(sharedKeyOf(data), data);

  // → the build of the account on top of it. One is kept: that of the last account asked about.
  async function accountFor(account, data) {
    const shared = await sharedFor(data);
    return accountBuild(`${accountDataKey(account)} ${sharedKeyOf(data)}`, { account, shared });
  }

  // → BossListView | null (no such account)
  //   { accountId, mode, bank: { known, at, source }, missing: [datasetName], dataAt: { [datasetName]: ms|null },
  //     rows: [BossRow], errors }
  // BossRow: the ReadinessResult of the boss with key, name, wikiPage, strategyPage, activityId
  // and hasSetup. missing and dataAt speak of the datasets the list is built from. errors
  // counts the rows of the boss table that are not in `rows` because building them threw. The
  // list judges every boss by the account's own Slayer task and never builds a whole setup.
  async function bosses(accountId) {
    const account = store.get(accountId);
    if (!account) return null;

    const data = await read(LIST_DATASETS);
    const built = await accountFor(account, data);
    const mode = settings.get().setupMode;
    // Kept, so that a view that asks again while nothing changed gets the same object.
    if (built.list?.mode !== mode) {
      const { ownership } = built.ctx;
      built.list = {
        mode,
        view: {
          accountId: account.id,
          mode,
          bank: { known: ownership.bankKnown, at: ownership.bankAt, source: ownership.bankSource },
          missing: LIST_DATASETS.filter((name) => !data[name]),
          dataAt: Object.fromEntries(LIST_DATASETS.map((name) => [name, fetchedAt(data[name])])),
          rows: built.rows,
          errors: built.failed.length,
        },
      };
    }
    return built.list.view;
  }

  // → SetupView | null (no such account, or no boss with that activity id)
  //   { accountId, activity: { id, kind, title, pages: [{ title, role, revid, checkedAt, stale }] }, mode,
  //     variants: [VariantSummary], chosen: { variantId, by: 'default'|'user'|'asked' } | null,
  //     result: SetupResult|null, extras: [InventoryResult & { from }], taskSwitch: boolean,
  //     unusable: [itemId], missing: [datasetName] }
  // extras: the inventories of the wiki page that are shown below those of the variant, from
  //   otherInventories(). taskSwitch: whether the switch "I am on a Slayer task for this boss"
  //   changes anything: the boss can be a Slayer task and the variant lists a task-only item.
  // The variant is the one asked for when the activity has it, else the one the account chose,
  // else the default. onTask true is the switch "I am on a Slayer task for this boss". A boss
  // without a setup (the wiki has no gear table for it, or the data is missing) has result null.
  // A setup that cannot be built rejects the call; nothing of it is kept.
  async function setup(accountId, { activityId, variantId = null, onTask = false } = {}) {
    const account = store.get(accountId);
    if (!account) return null;

    const data = await read(SETUP_DATASETS);
    const built = await accountFor(account, data);
    const key = bossKeyOf(activityId);
    // A boss whose row could not be built is not "no such boss".
    const failed = built.failed.find((entry) => entry.key === key);
    if (failed) throw new Error(failureLine(failed));
    const boss = built.bosses.get(key);
    if (!boss) return null;

    const { entry, call } = boss;
    const { activity } = entry;
    const mode = settings.get().setupMode;
    const view = {
      accountId: account.id,
      activity: { id: `${BOSS_PREFIX}${entry.key}`, kind: 'boss', title: entry.name, pages: [] },
      mode,
      variants: [],
      chosen: null,
      result: null,
      extras: [],
      taskSwitch: false,
      unusable: [...listOf(account.manual?.unusable)],
      missing: SETUP_DATASETS.filter((name) => !data[name]),
    };
    if (!activity) return view;

    // The account's own task says more than the switch does (it may be matched through a
    // Slayer category), so the switch only counts while the account is not on such a task.
    const switched = onTask === true && call.taskCtx.onTask !== true;
    const task = switched ? { ...call, taskCtx: { onTask: true, taskName: entry.name, category: null } } : call;
    // On a task other items are picked, so the summaries of the list are not those of this
    // setup: the strip and the reason of the variant are worked out for the task as well.
    if (switched) boss.onTaskSummaries ??= summariseVariants(built.ctx, task);
    const summaries = switched ? boss.onTaskSummaries : boss.summaries;

    const shown = defaultVariantId(activity, summaries, account);
    const variant = activity.variants.find((candidate) => candidate.id === variantId)
      ?? activity.variants.find((candidate) => candidate.id === shown.variantId);
    const isDefault = summaries.some((summary) => summary.isDefault && summary.id === variant.id);
    const by = shown.by === 'user' && shown.variantId === variant.id ? 'user' : isDefault ? 'default' : 'asked';

    const prices = data.prices;
    if (built.setups.pricesAt !== fetchedAt(prices)) built.setups = { pricesAt: fetchedAt(prices), built: new Map() };
    const kept = built.setups.built;
    const once = (id, build) => {
      if (!kept.has(id)) kept.set(id, build());
      return kept.get(id);
    };
    const ctx = { ...built.ctx, prices: prices?.value ?? null };

    return {
      ...view,
      activity: {
        id: activity.id,
        kind: activity.kind,
        title: activity.title,
        pages: activity.wikiPages.map((page) => ({ title: page.title, role: page.role, revid: page.revid, checkedAt: page.fetchedAt, stale: page.stale })),
      },
      variants: summaries,
      chosen: { variantId: variant.id, by },
      result: once(JSON.stringify([entry.key, variant.id, mode, switched]), () => buildSetup(ctx, { ...task, variant, summaries }, mode)),
      // The inventories of the page that are not the variant's own. A variant that has an
      // inventory gets those that belong to no variant, which are the same for all of them.
      extras: once(JSON.stringify([entry.key, mode, variant.inventories.length > 0 ? null : variant.id]), () => otherInventories(ctx, { ...task, variant }, mode)),
      taskSwitch: canBeTask(entry) && listsTaskOnly(built.ctx, variant),
    };
  }

  // Stores the variant the user opened as the account's choice for the activity.
  // → true when the activity has the variant and the choice is stored, else false.
  async function chooseVariant(accountId, activityId, variantId) {
    if (!store.get(accountId)) return false;
    const shared = await sharedFor(await read(LIST_DATASETS));
    const activity = shared.bosses.get(bossKeyOf(activityId))?.activity;
    if (!activity?.variants.some((variant) => variant.id === variantId)) return false;

    // Read after the wait, so a choice that was stored meanwhile is built on, not lost.
    const choices = store.get(accountId)?.manual?.variantChoice ?? {};
    if (Object.hasOwn(choices, activity.id) && choices[activity.id] === variantId) return true;
    const stored = await store.setManual(accountId, { variantChoice: { ...choices, [activity.id]: variantId } });
    // The store refuses a map that has grown too long as a whole.
    const kept = stored?.manual?.variantChoice;
    return kept !== undefined && kept !== null && Object.hasOwn(kept, activity.id) && kept[activity.id] === variantId;
  }

  // Builds what hangs on the datasets alone, so that the first list does not have to. Never
  // rejects: whatever goes wrong here goes wrong again, and is reported, when a view asks.
  async function warm() {
    try {
      await sharedFor(await read(LIST_DATASETS));
    } catch (error) {
      console.error('Could not prepare the boss data:', messageOf(error));
    }
  }

  // Builds the list and then every setup of every boss in both modes, with the account's own
  // Slayer task, and checks each against the rules a setup must keep. → [string]: one line per
  // broken rule ("<activity id> <variant id> <mode>: …"), one per boss whose row could not be
  // built and one per setup whose build threw; [] when all of it is sound. A line is for a
  // log or a test run, never for the user.
  async function selfCheck(accountId) {
    const account = store.get(accountId);
    // Not an empty list: that would say the account's setups are sound.
    if (!account) return ['the account is not in the store'];

    const data = await read(SETUP_DATASETS);
    const built = await accountFor(account, data);
    const ctx = { ...built.ctx, prices: data.prices?.value ?? null };
    const lines = built.failed.map(failureLine);

    // Each setup on its own, so one that throws does not hide the others.
    function check(where, build, problemsOf) {
      let step = 'built';
      try {
        const made = build();
        step = 'checked';
        lines.push(...problemsOf(made).map((problem) => `${where}: ${problem}`));
      } catch (error) {
        lines.push(`${where}: the setup could not be ${step}: ${messageOf(error)}`);
      }
    }

    for (const { entry, call, summaries } of built.bosses.values()) {
      const { activity } = entry;
      if (!activity) continue;
      for (const variant of activity.variants) {
        const forVariant = { ...call, variant, summaries };
        for (const mode of SETUP_MODES) {
          check(`${activity.id} ${variant.id} ${mode}`, () => buildSetup(ctx, forVariant, mode), (result) => checkSetup(result, ctx, forVariant));
        }
        await yieldImpl();
      }
      // What setup() hands out besides: the inventories of the pages that fit no gear table.
      const forNone = { ...call, variant: null };
      for (const mode of SETUP_MODES) {
        check(
          `${activity.id} other setups ${mode}`,
          () => otherInventories(ctx, forNone, mode),
          (results) => {
            // With no variant on screen: the inventories of no variant, then those of the examples.
            const grids = [...activity.extras, ...activity.variants.filter((variant) => variant.kind === 'example').flatMap((variant) => variant.inventories)];
            if (results.length !== grids.length) return [`${results.length} other inventories, the pages have ${grids.length}`];
            return results.flatMap((result, i) => checkInventory(result, grids[i], ctx, forNone, mode).map((problem) => `inventory ${i + 1}, ${problem}`));
          },
        );
      }
      await yieldImpl();
    }
    return lines;
  }

  return { bank, bosses, setup, chooseVariant, warm, selfCheck };
}
