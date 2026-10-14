// Freshness chip: where a piece of synced data came from and how old it is. The Sources panel of
// the top bar lists every section with its source and age; in a view a chip stands only where its
// data is older than a day (staleChip), so old data is never mistaken for the state of the account
// right now, and fresh data does not repeat what the panel says.

import { FILE_DATED_SOURCES, STALE_MS } from '../../shared/account.js';
import { formatAge } from '../../shared/format.js';
import { sourceLabel } from '../../shared/sources.js';
import { html } from '../html.js';

// The labels live in the shared layer, where the reason sentences use them too.
export { sourceLabel };

// The age as the chip words it. Hiscores and the exporter date their data with the moment it was
// captured. What RuneLite's profile file delivers has no capture time: its `at` is when the app
// first saw the value it holds now, so the chip says "changed 3 h ago". Read as a capture time,
// that would call a bank nobody has looked at for a month three hours old.
export function ageText(source, at, now) {
  const age = formatAge(at, now);
  return FILE_DATED_SOURCES.includes(source) && age !== 'never' ? `changed ${age}` : age;
}

// Whether data of the moment `at` is older than a day at `now` (both epoch milliseconds): the
// rule of the chip's dot. Data without a moment is not called old.
export const isStale = (at, now) => Number.isFinite(at) && at > 0 && now - at > STALE_MS;

// `at` and `now` are epoch milliseconds. `label` is optional and names what
// the chip is about ("Bank") where the place it stands in does not say so.
export function freshnessChip({ label, source, at }, now) {
  const old = isStale(at, now);
  return html`<span class="chip${old ? ' chip-old' : ''}">${
    label ? html`<span class="chip-label">${label}</span>` : ''
  }<span class="chip-source">${sourceLabel(source)}</span><span class="chip-age">${ageText(source, at, now)}</span></span>`;
}

// The chip of data that is older than a day, and nothing for data that is not: what a view shows
// inline. The same fields as freshnessChip.
export function staleChip(fields, now) {
  return isStale(fields?.at, now) ? freshnessChip(fields, now) : '';
}
