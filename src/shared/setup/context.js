// The setup context: what every function of the Setup Advisor shares for one account and one
// state of the datasets. It is built once and reused for every boss; what differs per boss or
// per variant travels in the call object next to it.
//
// SetupContext { account, index, groups, conditionIndex, classIndex, requiredIndex, combatClasses,
//                weaponOrder, staffOrder, sets, prices, monsters, ownership, monstersOf(activity) }
// SetupCall    { activity, variant, taskCtx: { onTask, taskName, category }, kcOf(bossKey),
//                wilderness, summaries?, task?, monster? }
//   task: the account's current task, when the activity is shown for it:
//     { name, tier, master, location, unknownName }; else null or left out.
//   monster: the monster page the user picked for a task; else null or left out.
//
// This is a module of its own so that the modules which read the context need not import the
// one that builds a whole setup, which imports them. For the same reason it holds the two
// readings of a wiki name that every view model shares: refView() and namedId().

import { monsterVersion } from '../bosses/monsters.js';
import { createOwnership } from '../items/ownership.js';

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
