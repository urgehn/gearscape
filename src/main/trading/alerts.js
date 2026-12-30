// Tells the player of a good trade, of a recommended one whose price falls, of a price that fell unusually far and of one that has steadied after such a fall, while
// GearScape runs, also when it is minimised or shows another page. On until the player turns it off, and it looks as often as
// the player set and not more. What counts as a good trade or as a fall is the desk's own answer (desk.look, desk.sinking, desk.drops); the
// player's limits and the words are shared/trading/alerts.js. Nothing runs once the app is closed, and nothing of what was
// told is stored.

import { alertOf, alertText, asTold, dropsToTell, leastToTell, readAlertSettings, sinkingToTell, stillTold, tradesToTell } from '../../shared/trading/alerts.js';
import { readTradingPrefs } from '../../shared/trading/prefs.js';

const MINUTE_MS = 60 * 1000;
const NOTHING_TOLD = Object.freeze({ flips: Object.freeze({}), sinking: Object.freeze({}), drops: Object.freeze({}) });
// Which of these an alert of a kind is noted under.
const SORTS = Object.freeze({ flip: 'flips', sinking: 'sinking', falling: 'drops', steady: 'drops' });

// The prices are those of the main game, so nothing is looked for while the account plays in another market or in one nobody
// knows, and nothing is told where that changed during the look. Such a turn is not used up.
//
// activeId() → the id of the account in use, or null. marketOf(accountId) and stampOf(accountId): where it plays, and what
// changes with every change of that (main/market/store.js). look(accountId) → Promise of the trades that
// pass right now, best first, [] for an account that may not use GE Trading, null while there are no
// prices of now to judge by. sinking(accountId) → Promise of the recommended items that fell since. drops(accountId) → Promise of the falls of now, [] where there are none or they cannot be told.
// notify({ itemId, title, body, picture }) → Promise of whether the computer showed it. onAlert(accountId, alert): told of every
// alert, shown by the computer or not (alertOf() of shared/trading/alerts.js).
export function createTradeAlerts({ settings, activeId, marketOf, stampOf, look, sinking, drops, notify, onAlert, now = Date.now, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval }) {
  for (const [name, given] of Object.entries({ marketOf, stampOf, sinking, drops, onAlert })) {
    if (typeof given !== 'function') throw new TypeError(`createTradeAlerts: expected ${name}`);
  }
  let timer = null;
  let lookedAt = null;
  let looking = false;
  const told = new Map(); // account id → { flips, sinking, drops }, each { [item id]: { kind, at, gone } }

  // → Promise of whether there was anything to judge by.
  async function tell(accountId) {
    const stamp = stampOf(accountId);
    const trades = await look(accountId);
    if (trades === null) return false;
    const sunk = activeId() === accountId ? await sinking(accountId) : [];
    const fallen = readAlertSettings(settings.get()).drops && activeId() === accountId ? await drops(accountId) : [];
    // Another account may have come into use, or the alerts been changed, during the wait.
    if (activeId() !== accountId) return true;
    if (marketOf(accountId) !== 'main' || stampOf(accountId) !== stamp) return false;
    const before = told.get(accountId) ?? NOTHING_TOLD;
    const known = { flips: stillTold(before.flips, trades), sinking: stillTold(before.sinking, sunk), drops: stillTold(before.drops, fallen) };
    const limits = readAlertSettings(settings.get());
    const minProfit = leastToTell(limits, readTradingPrefs(settings.get()).minTradeProfit);
    // The best one of each sort alone: the next look tells of the next. What was recommended and falls is told of at once, all
    // of it, and not a second time as a fall.
    const warnings = sinkingToTell(sunk, limits, known.sinking, now());
    const [trade] = tradesToTell(trades, { ...limits, minProfit }, known.flips, now());
    const falls = dropsToTell(fallen.filter(({ id }) => !sunk.some((item) => item.id === id)), limits, known.drops, now());
    // The newest alert is the one on top: the warnings, then the trade.
    const chosen = [falls.find(({ kind }) => kind === 'falling'), falls.find(({ kind }) => kind === 'steady'), trade, ...warnings].filter(Boolean);
    for (const subject of chosen) {
      const sort = SORTS[subject.kind ?? 'flip'];
      known[sort] = asTold(known[sort], subject, now());
    }
    told.set(accountId, known);
    for (const subject of chosen) {
      onAlert(accountId, alertOf(subject, now()));
      await notify({ itemId: subject.id, picture: subject.icon ?? null, ...alertText(subject) });
    }
    return true;
  }

  // Runs every minute and mostly does nothing: so a change of the settings needs no word of it, and a
  // computer that slept looks once when it wakes up and not once for every turn it missed.
  async function tick() {
    const { enabled, minutes } = readAlertSettings(settings.get());
    const accountId = activeId();
    if (!enabled || accountId === null || looking || marketOf(accountId) !== 'main') return;
    const at = now();
    if (lookedAt !== null && at >= lookedAt && at - lookedAt < minutes * MINUTE_MS) return;
    looking = true;
    lookedAt = at;
    try {
      // Without prices the turn is not used up: the next minute tries again. How soon a price that could
      // not be fetched is asked for again is up to the data registry, which waits longer each time.
      if (!(await tell(accountId))) lookedAt = null;
    } catch (error) {
      console.error('Could not look for a trade to tell of:', error?.code ?? 'unknown');
    } finally {
      looking = false;
    }
  }

  return {
    start() {
      timer ??= setIntervalImpl(tick, MINUTE_MS);
    },
    stop() {
      if (timer !== null) clearIntervalImpl(timer);
      timer = null;
    },
    // → Promise of whether the computer showed it.
    test: () => notify({ itemId: null, title: 'GearScape test alert', body: 'This is how a trade alert looks. It says what to buy, at which price, and what can go wrong.' }),
  };
}
