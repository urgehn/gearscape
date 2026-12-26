// Tells the player what happened to the gear while GearScape runs, also when it is minimised: a price that moved far
// within 30 days, and valuable gear that is no longer seen in use. Off until the player turns it on. What is worth
// telling, for whom, and what was told before is the desk's to say (desk.notable, desk.told); the words are
// shared/portfolio/alerts.js. Nothing runs once the app is closed.

import { alertText, toldKey } from '../../shared/portfolio/alerts.js';
import { readPortfolioSettings } from '../../shared/portfolio/settings.js';

const MINUTE_MS = 60 * 1000;
const LOOK_MS = 30 * MINUTE_MS;

// activeId() → the id of the account in use, or null. desk: createPortfolioDesk(). notify({ title, body }) → Promise of
// whether it was shown.
export function createPortfolioAlerts({ settings, activeId, desk, notify, now = Date.now, setIntervalImpl = setInterval, clearIntervalImpl = clearInterval }) {
  let timer = null;
  let lookedAt = null;
  let looking = false;

  // → Promise of whether there was anything to judge by.
  async function tell(accountId) {
    const found = await desk.notable(accountId);
    if (found === null) return false;
    // Another account may have come into use during the wait.
    if (found.length === 0 || activeId() !== accountId) return true;
    if (await notify(alertText(found))) await desk.told(accountId, found.map(toldKey));
    return true;
  }

  // Runs every minute and mostly does nothing, for the reasons given in trading/alerts.js.
  async function tick() {
    const accountId = activeId();
    if (!readPortfolioSettings(settings.get()).alerts || accountId === null || looking) return;
    const at = now();
    if (lookedAt !== null && at >= lookedAt && at - lookedAt < LOOK_MS) return;
    looking = true;
    lookedAt = at;
    try {
      // The first look only asks for the prices of 30 days ago and the needs of the account, so the next minute tries again.
      if (!(await tell(accountId))) lookedAt = null;
    } catch (error) {
      console.error('Could not look for news of the gear:', error?.code ?? 'unknown');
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
  };
}
