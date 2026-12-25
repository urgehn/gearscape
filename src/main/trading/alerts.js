// Tells the player of a good trade while GearScape runs, also when it is minimised. Off until the player
// turns it on, and then it looks as often as the player set and not more. What counts as a good trade is
// the recommendation's own answer (desk.look); the player's limits and the words are shared/trading/alerts.js.
// Nothing runs once the app is closed, and nothing of what was told is stored.

import { alertText, readAlertSettings, tradesToTell } from '../../shared/trading/alerts.js';

const MINUTE_MS = 60 * 1000;

// activeId() → the id of the account in use, or null. look(accountId) → Promise of the trades that
// pass right now, best first, [] for an account that may not use GE Trading. notify({ itemId, title,
// body }) → Promise of whether it was shown.
export function createTradeAlerts({ settings, activeId, look, notify, now = Date.now, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval }) {
  let timer = null;
  let lookedAt = null;
  let looking = false;
  const told = new Map(); // account id → { [item id]: { at, expectedProfit } }

  async function tell(accountId) {
    const trades = await look(accountId);
    // Another account may have come into use, or the alerts been changed, during the wait.
    if (activeId() !== accountId) return;
    const before = told.get(accountId) ?? {};
    // The best one alone: the next look tells of the next.
    const [trade] = tradesToTell(trades, readAlertSettings(settings.get()), before, now());
    if (trade === undefined) return;
    if (await notify({ itemId: trade.id, ...alertText(trade) })) told.set(accountId, { ...before, [trade.id]: { at: now(), expectedProfit: trade.expectedProfit } });
  }

  // Runs every minute and mostly does nothing: so a change of the settings needs no word of it, and a
  // computer that slept looks once when it wakes up and not once for every turn it missed.
  async function tick() {
    const { enabled, minutes } = readAlertSettings(settings.get());
    const accountId = activeId();
    if (!enabled || accountId === null || looking) return;
    const at = now();
    if (lookedAt !== null && at >= lookedAt && at - lookedAt < minutes * MINUTE_MS) return;
    looking = true;
    lookedAt = at;
    try {
      await tell(accountId);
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
