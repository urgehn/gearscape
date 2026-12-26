// How a price moved, as the page writes it everywhere: an arrow or a line, a sign, the amount, the percentage and a
// color. The color stands on the change alone, and never says anything the sign does not.
import { formatGp, formatNumber } from '../../../shared/format.js';
import { percentOf } from '../../../shared/portfolio/trend.js';
import { html } from '../../html.js';
import { ICONS } from './icons.js';

const TONES = Object.freeze({ up: ['is-up', 'Up'], down: ['is-down', 'Down'], flat: ['is-flat', 'Stable'] });
// From ten times on the percentage is no help any more, and takes the room of the amount.
const LARGE = 10;

const signOf = (value) => (value > 0 ? '+' : value < 0 ? '-' : '');
const shareText = (share) => (Math.abs(share) >= LARGE ? '>999%' : `${signOf(share)}${percentOf(share)}`);

// change: of changeOf() (shared/portfolio/trend.js), or null for one that is not known, which `missing` is the word for. times: how
// many copies it counts for, where it is that of one.
export function changeValue(change, { times = 1, missing = 'Unknown' } = {}) {
  if (change === null) return html`<span class="gear-change is-unknown">${missing}</span>`;
  const [tone, word] = TONES[change.tone];
  const gp = change.gp * times;
  return html`<span class="gear-change ${tone}" title="${formatNumber(gp)} gp"><span class="gear-arrow" role="img" aria-label="${word}">${ICONS[change.tone]}</span><span class="gear-change-gp">${gp > 0 ? '+' : ''}${formatGp(gp)}</span> <span class="gear-change-share">${shareText(change.share)}</span></span>`;
}

// gp that a sale brings, or brought, beyond what was paid: { gp, share } → as changeValue() takes it. Here every gp counts, where a
// price that moved by less than 1% is called stable.
export const earnedChange = (gain) => ({ ...gain, tone: gain.gp > 0 ? 'up' : gain.gp < 0 ? 'down' : 'flat' });

// One line of a card: a label, and what stands under those of the other lines.
export const gearLine = (label, value) => html`<div class="gear-line"><span class="gear-line-label">${label}</span> ${value}</div>`;
export const changeLine = (label, change, options) => gearLine(label, changeValue(change, options));
