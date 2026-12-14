// Unlock nudge: what a gated view shows in place of paid content. It names
// what is locked, offers Buy, and says where a license key is entered.

import { html } from '../html.js';
import { emptyState } from './emptyState.js';

// TODO(owner): set to the real Gumroad product URL (keep the gumroad.com host so open-external is allowed)
const BUY_URL = 'https://gumroad.com/l/gearscape';

// what: the locked feature, as a phrase such as "the boss helper" or "Upgrades".
export function unlockNudge(what) {
  const action = html`<button type="button" class="btn" data-action="open-external" data-url="${BUY_URL}">Buy</button><div class="note-box">Already bought it? Enter your license key in Settings.</div>`;
  return emptyState(html`Unlock ${what}`, html`${what} is part of the paid version of GearScape.`, action);
}
