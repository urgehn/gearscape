// The setup context: what every function of the Setup Advisor shares for one account and one
// state of the datasets. It is built once and reused for every boss; what differs per boss or
// per variant travels in the call object next to it.
//
// SetupContext { account, index, groups, conditionIndex, classIndex, weaponOrder, staffOrder,
//                sets, prices, monsters, ownership, monstersOf(activity) }
// SetupCall    { activity, variant, taskCtx: { onTask, taskName, category }, kcOf(bossKey),
//                wilderness, summaries? }
//
// This is a module of its own so that the modules which read the context need not import the
// one that builds a whole setup, which imports them.

import { monsterVersion } from '../bosses/monsters.js';
import { createOwnership } from '../items/ownership.js';

// Whether a row is the monster an activity names: by its page when the activity gives one (the
// wiki has "King Black Dragon" on two pages under one name and version), else by its name, and
// by its version unless the activity asks for every version.
function isNamed(row, monster) {
  const samePlace = typeof monster?.page === 'string' ? row.page === monster.page : row.name === monster?.name;
  return samePlace && (typeof monster.version !== 'string' || monsterVersion(row) === monster.version);
}

// input: { account, index, groups, conditionIndex, classIndex, weaponOrder, staffOrder, sets,
//          prices: { [id]: { high, low } }|null, monsters: [MonsterRow] }
// account may be null. classIndex, weaponOrder and staffOrder are null until they are built;
// sets (the resolved Grand Exchange sets), prices and monsters may be missing, as the datasets
// they come from may be. → SetupContext: the input with `ownership` (what the account holds)
// and `monstersOf`. It holds Maps and stays in the main process.
export function createSetupContext(input) {
  const {
    account = null,
    index,
    groups = null,
    conditionIndex = null,
    classIndex = null,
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
