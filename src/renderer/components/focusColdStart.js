// The invitation shown where a focus would stand when the account has none. It only points the
// player to where a focus is set (the "Set as my focus" button on a boss, quest, diary or unlock
// page); setting one still goes through that existing channel. Shared by the Dashboard and Next
// steps so the copy cannot drift.

import { html } from '../html.js';

export function focusColdStart() {
  return html`<section class="card focus-start"><span class="focus-start-text">Pick something to work toward: open a boss, quest, diary or unlock and press 'Set as my focus'.</span><button type="button" class="btn btn-sm" data-action="nav" data-view="bosses">Browse bosses</button></section>`;
}
