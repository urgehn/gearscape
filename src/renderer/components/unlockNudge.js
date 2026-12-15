// Unlock nudge: what a gated view shows in place of paid content. It names
// what is locked, offers Buy, and says where a license key is entered.

import { html } from '../html.js';
import { emptyState } from './emptyState.js';

// The real Gumroad product URL (seller subdomain is allowed by the *.gumroad.com host check).
const BUY_URL = 'https://urge.gumroad.com/l/gearscape';

// what: the locked feature, as a phrase such as "the boss helper" or "Upgrades". extra: an
// optional line shown above Buy, such as which bosses can be opened in full for free.
export function unlockNudge(what, extra = '') {
  const tryFirst = extra === '' ? '' : html`<div class="note-box">${extra}</div>`;
  const action = html`${tryFirst}<button type="button" class="btn" data-action="open-external" data-url="${BUY_URL}">Buy</button><div class="note-box">Already bought it? Enter your license key in Settings.</div>`;
  return emptyState(html`Unlock ${what}`, html`${what} is part of the paid version of GearScape.`, action);
}
