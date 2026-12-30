// The trade alerts: on or off, how often is looked, and the player's own limits. What is typed is kept until
// Apply; on and off work at once.
import { parseAmount } from '../../../shared/trading/amount.js';
import { formatGp } from '../../../shared/format.js';
import { ALERT_CONFIDENCE, ALERT_MINUTES, leastToTell } from '../../../shared/trading/alerts.js';
import { html } from '../../html.js';
import { button, field } from './parts.js';

const CONFIDENCE_WORDS = { medium: 'Medium or high', high: 'High only' };
const TESTED = {
  shown: 'Test alert sent. If you did not see it, look in the notification centre, and check that Do not disturb is off.',
  failed: 'Windows did not show it. Turn on notifications for GearScape under Settings, System, Notifications in Windows.',
};

const FIELDS = [
  { id: 'alert-min-profit', key: 'minProfit', label: 'Expected profit (gp, 0 = automatic)' },
  { id: 'alert-min-roi', key: 'minRoi', label: 'Return of at least (%)' },
  { id: 'alert-min-volume', key: 'minVolume', label: 'Traded per hour, at least' },
];
export const ALERT_INPUTS = Object.freeze({
  ...Object.fromEntries(FIELDS.map(({ id, key }) => [id, key])),
  'alert-minutes': 'minutes',
  'alert-confidence': 'minConfidence',
});

const shownValue = (key, value) => (key === 'minRoi' ? Number((value * 100).toFixed(4)) : value);

function typedShare(text) {
  const typed = String(text).trim().replace('%', '').replace(',', '.');
  const share = typed === '' ? Number.NaN : Number(typed) / 100;
  return share >= 0 && share <= 10 ? share : null;
}

// stored: the settings as they are. draft: { [key]: text }. → the bundle to store; what is no number, or no
// choice there is, keeps its stored value.
export function alertsFrom(stored, draft = {}) {
  const read = {
    minProfit: parseAmount,
    minVolume: parseAmount,
    minRoi: typedShare,
    minutes: (value) => (ALERT_MINUTES.includes(Number(value)) ? Number(value) : null),
    minConfidence: (value) => (ALERT_CONFIDENCE.includes(value) ? value : null),
  };
  const changed = Object.entries(draft).map(([key, value]) => [key, read[key]?.(value) ?? null]).filter(([, value]) => value !== null);
  return { ...stored, ...Object.fromEntries(changed) };
}

const choice = (id, label, options, chosen) => html`<label class="getrade-filter">${label}<select class="input-full" id="${id}" data-input="${id}">${options.map(([value, word]) => html`<option value="${value}"${String(value) === String(chosen) ? html` selected` : ''}>${word}</option>`)}</select></label>`;

// alerts: the stored settings. goal: the profit wanted of a trade. state: { alertDraft?, alertTest? }.
export function alertSettings(alerts, goal, state) {
  const draft = state.alertDraft ?? {};
  const shown = (key) => draft[key] ?? shownValue(key, alerts[key]);
  return html`<section class="card getrade-alerts"><div class="getrade-best-top"><h2 class="card-title">${alerts.enabled ? 'Alerts are on' : 'Alerts are off'}</h2>${button('alert-toggle', alerts.enabled ? 'Turn off' : 'Turn on', { primary: !alerts.enabled })}</div><p>GearScape tells you when a trade passes every check, is expected to bring at least ${formatGp(leastToTell(alerts, goal))} gp and stays within your limits below. It warns you when an item it recommended in the last day falls 7% or more. You get a Windows notification and a notice on the page you are on, also while GearScape is minimised.</p><p>${alerts.drops ? 'You also hear of other items whose price fell unusually far, and again if one steadies. A fall is not a reason to buy.' : 'You do not hear of prices that fell.'} ${button('alert-drops', alerts.drops ? 'Turn off price drops' : 'Turn on price drops', { small: true })}</p><p class="getrade-hint">Nothing is checked while GearScape is closed. You hear of the same chance once, and again only if it went away and came back after at least 4 hours. While alerts are on, GearScape asks the OSRS Wiki for prices as often as you choose here.</p><div class="getrade-filters" role="group" aria-label="Limits of the alerts">${[
    choice('alert-minutes', 'Look every', ALERT_MINUTES.map((minutes) => [minutes, `${minutes} minutes`]), shown('minutes')),
    ...FIELDS.map(({ id, key, label }) => field({ id, label, value: shown(key), enter: 'alert-apply' })),
    choice('alert-confidence', 'Confidence', ALERT_CONFIDENCE.map((level) => [level, CONFIDENCE_WORDS[level]]), shown('minConfidence')),
  ]}${button('alert-apply', 'Apply', { small: true, primary: true })}</div><div class="getrade-buttons">${button('alert-test', 'Send a test alert')}</div>${state.alertTest === undefined ? '' : html`<div class="note-box" role="status">${TESTED[state.alertTest]}</div>`}</section>`;
}
