// "NPC aggression protection" on the page of a boss in the God Wars Dungeon: which gods have followers around the boss, what the setup
// wears for each, whether it is held, and what to use or buy where nothing is worn. Draws the `protection` of a SetupResult
// (protectionOf(), src/shared/setup/aggression.js) and works out nothing of its own; nothing for a setup without one.
import '../styles/setup.css';
import { formatGp } from '../../shared/format.js';
import { html } from '../html.js';
import { itemIcon } from './itemIcon.js';

export const AGGRESSION_TITLE = 'NPC aggression protection';
const ABOUT = 'Wear one item for each god and its followers around the boss leave you alone. It does not protect you from the boss itself.';
const ESTIMATE = 'How much damage an item costs is an estimate from its bonuses, not a full DPS calculation.';

const SLOT_WORDS = { ammo: 'ammo slot', head: 'head', cape: 'cape', neck: 'neck', body: 'body', shield: 'shield', legs: 'legs', hands: 'hands', feet: 'feet', ring: 'ring', weapon: 'weapon' };
const listOf = (value) => (Array.isArray(value) ? value : []);
// What an item costs, in words. Of the damage an estimate from the bonuses, so never closer than a whole percent; of the defence only
// where it is felt.
const costOf = ({ loss, defenceLost }) => {
  const damage = loss < 0.001 ? 'no damage lost' : loss < 0.01 ? 'under 1% less damage' : `about ${Math.round(loss * 100)}% less damage`;
  return defenceLost < 0.05 ? damage : `${damage}, ${Math.round(defenceLost * 100)}% less defence`;
};
const OWNED = { true: 'in your bank', false: 'not in your bank' };

const item = (it) => html`${itemIcon(it)}<span class="req-name">${it.name}</span><span class="aggression-slot">${SLOT_WORDS[it.slot] ?? it.slot}</span>`;
const line = (label, content) => html`<div class="aggression-line"><span class="aggression-label">${label}</span>${content}</div>`;

function godRow({ god, covered, swap, use, others, taken, buy }, bank) {
  const worn = listOf(covered);
  // Protected by what the setup wears: in "From my bank" that is held, in the wiki's setup it may not be.
  const safe = worn.length > 0 && worn.some(({ owned }) => owned !== false);
  const said = (it) => (bank || it.owned === null ? '' : html`<span class="aggression-note">${OWNED[it.owned]}</span>`);
  const why = swap ? `${swap.instead === null ? 'In an empty slot' : `Instead of ${swap.instead}`}: ${costOf(swap)}.` : '';
  return html`<li class="aggression-god${safe ? ' aggression-safe' : ' aggression-open'}">
    <div class="aggression-head"><span class="aggression-mark" aria-hidden="true">${safe ? '✓' : '!'}</span><b>${god}</b><span class="aggression-state">${safe ? 'Protected' : bank ? 'Not protected' : use?.owned === true ? 'Swap yours in' : 'Needs an item'}</span></div>
    ${worn.map((it) => line(bank ? 'Wear' : 'Wiki setup', html`${item(it)}${said(it)}${swap?.slot === it.slot ? html`<span class="aggression-note">${why}</span>` : ''}`))}
    ${use ? line(use.owned === true ? 'You have' : 'Use', html`${item(use)}${use.owned === true ? '' : said(use)}<span class="aggression-note">${costOf(use)}${bank ? ', so it was not put on' : ''}</span>`) : ''}
    ${taken ? html`<div class="aggression-more">${taken.name} from your bank would take the slot of ${taken.by}.</div>` : ''}
    ${buy ? line(swap ? 'Or buy' : 'Buy', html`${item(buy)}<span class="aggression-note">about ${formatGp(buy.price)} gp, ${costOf(buy)}</span>`) : ''}
    ${listOf(others).length === 0 ? '' : html`<div class="aggression-more">Also in your bank: ${others.join(', ')}</div>`}
  </li>`;
}

// result: a SetupResult. → markup, '' where the boss has no followers of a god around it.
export function aggressionBlock(result) {
  const gods = listOf(result?.protection);
  if (gods.length === 0) return '';
  return html`<div class="setup-block aggression"><div class="setup-sub">${AGGRESSION_TITLE}</div><p class="aggression-about">${ABOUT} ${ESTIMATE}</p><ul class="aggression-gods">${gods.map((each) => godRow(each, result.mode === 'bank'))}</ul></div>`;
}
