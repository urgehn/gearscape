// The setup context: what every function of the Setup Advisor shares for one account and one
// state of the datasets. It is built once and reused for every boss; what differs per boss or
// per variant travels in the call object next to it.
//
// SetupContext { account, index, groups, conditionIndex, classIndex, requiredIndex, combatClasses,
//                weaponOrder, staffOrder, sets, prices, monsters, ownership, monstersOf(activity) }
// SetupCall    { activity, variant, taskCtx: { onTask, taskName, category }, kcOf(bossKey),
//                zone, wilderness, wildernessTask, summaries?, task?, monster? }
//   zone: 'in' | 'approach' | 'task' | null, where the activity is done (the Wilderness spec's
//     3.4): a boss's own zone, else 'task' for an activity of a task of Krystilia's, else null.
//   wilderness: the activity is done in the Wilderness, so a Wilderness weapon counts there (the
//     location condition of §7.4): the zone is 'in' or 'task'. Not at the King Black Dragon,
//     whose lair is only reached through it.
//   wildernessTask: the account's task is one of Krystilia's and is shown for this activity. What
//     speaks of the task (WILDERNESS_TASK, the general Wilderness table) reads this, not the zone.
//   callZone() works out zone and wilderness; the engines' callOf() is its one caller.
//   task: the account's current task, when the activity is shown for it:
//     { name, tier, master, location, unknownName }; else null or left out.
//   monster: the monster page the user picked for a task; else null or left out.
//
// This is a module of its own so that the modules which read the context need not import the
// one that builds a whole setup, which imports them. For the same reason it holds the readings
// of a wiki name that every view model shares: refView(), namedId() and tradeOf().

import { monsterVersion } from '../bosses/monsters.js';
import { createOwnership } from '../items/ownership.js';
import { midPrice } from '../prices.js';

// Whether a row is the monster an activity names: by its page when the activity gives one (the
// wiki has "King Black Dragon" on two pages under one name and version), else by its name, and
// by its version unless the activity asks for every version.
function isNamed(row, monster) {
  const samePlace = typeof monster?.page === 'string' ? row.page === monster.page : row.name === monster?.name;
  return samePlace && (typeof monster.version !== 'string' || monsterVersion(row) === monster.version);
}

// input: { account, index, groups, conditionIndex, classIndex, requiredIndex, combatClasses,
//          weaponOrder, staffOrder, sets, prices: { [id]: { high, low } }|null, monsters: [MonsterRow] }
// account may be null. classIndex, weaponOrder and staffOrder are null until they are built;
// requiredIndex (the table of required Slayer items, from buildRequiredIndex()) is null where
// no row is to be applied; combatClasses (slayer-combat-classes.json) is null where no category
// is to be held against it; sets (the resolved Grand Exchange sets), prices and monsters may be
// missing, as the datasets they come from may be. → SetupContext: the input with `ownership`
// (what the account holds) and `monstersOf`. It holds Maps and stays in the main process.
export function createSetupContext(input) {
  const {
    account = null,
    index,
    groups = null,
    conditionIndex = null,
    classIndex = null,
    requiredIndex = null,
    combatClasses = null,
    weaponOrder = null,
    staffOrder = null,
    sets = null,
    prices = null,
    monsters,
  } = input ?? {};
  const rows = Array.isArray(monsters) ? monsters : [];

  return {
    account,
    index,
    groups,
    conditionIndex,
    classIndex,
    requiredIndex,
    combatClasses,
    weaponOrder,
    staffOrder,
    sets,
    prices,
    monsters: rows,
    ownership: createOwnership({ account, index, sets }),
    // → the rows of the monsters an activity is about, each once, in the order of the dataset.
    monstersOf(activity) {
      const named = Array.isArray(activity?.monsters) ? activity.monsters : [];
      return named.length === 0 ? [] : rows.filter((row) => named.some((monster) => isNamed(row, monster)));
    },
  };
}

// The zones a boss has of its own (boss-keys.json, the Wilderness spec's 3.1).
const BOSS_ZONES = ['in', 'approach'];

// activity: an Activity, or null. wildernessTask: the account's task is one of Krystilia's and
// is shown for the activity (only true counts). → { zone, wilderness } of the call (D1 of the
// Wilderness plan): the activity's own zone where it has one, 'in' or 'approach', whatever the
// task; else 'task' for a task of Krystilia's; else null. wilderness: the zone is 'in' or 'task'.
export function callZone(activity, wildernessTask) {
  const own = activity?.wilderness?.zone;
  const zone = BOSS_ZONES.includes(own) ? own : wildernessTask === true ? 'task' : null;
  return { zone, wilderness: zone === 'in' || zone === 'task' };
}

// index: the wiki item index. ref: an ItemRef. → RefView { wikiName, kind, id, image }: a wiki
// name as a view model carries it. `id` is the item the name is shown by (the display id of
// its page), and null, like `image`, for a name that is no item.
export function refView(index, ref) {
  return {
    wikiName: ref.wikiName,
    kind: ref.kind,
    id: ref.displayId,
    image: ref.displayId === null ? null : index.imageOf(ref.displayId),
  };
}

// → the id of the item a wiki name itself names, null for a name that is no item. A name that
// spells out a version ("Prayer potion(3)", "Ring of suffering (ri)") names that version, while
// the name is shown by its page. What is said of the item's price is said of this id.
export function namedId(ref) {
  return ref?.exactIds?.[0] ?? ref?.displayId ?? null;
}

// ctx: a SetupContext (its index and prices). ref: an ItemRef. → { price: number|null,
// tradeable: boolean|null }: what the item costs, and whether it can be traded at all, as the
// Recommended lists and the items "From my bank" did not find show it.
// The wiki names a weapon that takes charges by its charged version ("Tumeken's shadow",
// "Toxic blowpipe"), which nobody can trade; what is bought is the uncharged, inactive or empty
// version of the same item page. So the item the name itself names is asked first, and where
// that has no price, the versions of its page that are traded: the cheapest of them. An item
// is untradeable only when no version of its page can be traded. A group has no one price,
// and is answered for by the item it is shown by.
export function tradeOf(ctx, ref) {
  const { index, prices } = ctx;
  const named = namedId(ref);
  if (named === null) return { price: null, tradeable: null };
  if (ref.kind !== 'item') return { price: null, tradeable: index.isTradeable(named) };

  const page = index.row(named)?.page;
  const versions = [...new Set([named, ...(page === undefined ? [] : index.idsOfPage(page))])];
  const traded = versions.filter((id) => index.isTradeable(id) === true);
  const tradeable = traded.length > 0 ? true : versions.every((id) => index.isTradeable(id) === false) ? false : null;

  const own = midPrice(prices?.[named]);
  if (own !== null) return { price: own, tradeable };
  const others = traded.map((id) => midPrice(prices?.[id])).filter((price) => price !== null);
  return { price: others.length > 0 ? Math.min(...others) : null, tradeable };
}

// → ReqContext for evaluateReq(): the account and what it holds from the context, the kill
// counts and the task match from the call. A call that lacks one of the two answers "not
// known" there, never "no".
export function reqContext(ctx, call) {
  return {
    account: ctx.account,
    counts: ctx.ownership.counts,
    complete: ctx.ownership.poolComplete,
    kcOf: typeof call?.kcOf === 'function' ? call.kcOf : () => null,
    onTaskFor: () => call?.taskCtx?.onTask ?? 'unknown',
  };
}
