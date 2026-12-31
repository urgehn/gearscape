// One trade alert in GearScape itself: on top of whichever page is open when it comes, in the list on the Alerts tab, and on the
// page of its item. What it says was settled in the main process (alertOf() of shared/trading/alerts.js). A price that still falls
// has no figures of a trade, and none are shown; one of a recommended item that falls has no more than the two prices in its words.
import { formatAge, formatNumber } from '../../../shared/format.js';
import { html } from '../../html.js';
import { itemIcon } from '../itemIcon.js';
import { exact, gp, percent } from './parts.js';

const KINDS = { flip: ['Flip', 'badge-green'], steady: ['Possible buy', 'badge-orange'], falling: ['Price drop, not a buy', 'badge-muted'], sinking: ['Falling', 'badge-orange'] };
const RISKS = { low: 'Low', medium: 'Medium', high: 'High' };

const fact = (label, value) => html`<span class="trade-alert-fact"><span class="trade-alert-label">${label}</span> ${value}</span>`;

// The profit that is counted on comes first, and what it is at the most says so.
const plan = (alert) => (alert.buy === null ? [] : [
  fact('Buy at', gp(alert.buy)),
  fact('Sell at', gp(alert.sell)),
  fact('Profit on each', `${gp(alert.netPerUnit)} after tax`),
  fact('Quantity', formatNumber(alert.quantity)),
  fact('Expected profit', html`about ${exact(alert.expectedProfit)}`),
  fact(alert.kind === 'steady' ? 'If it climbs halfway back' : 'If everything fills', exact(alert.potentialProfit)),
  fact('ROI', percent(alert.roi)),
]);

// actions: what stands at its end, '' for nothing.
export function tradeAlert(alert, now, actions = '') {
  const [word, badge] = KINDS[alert.kind] ?? KINDS.flip;
  const { volumePerHour: volume, riskLevel: risk } = alert;
  return html`<div class="trade-alert">${itemIcon({ name: alert.name, image: alert.icon })}<div class="trade-alert-body"><div class="trade-alert-top"><strong>${alert.title}</strong> <span class="badge ${badge}">${word}</span> <span class="trade-alert-label">${formatAge(alert.at, now)}</span></div><div class="trade-alert-facts">${plan(alert)}${volume === null ? '' : fact('Traded per hour', `${formatNumber(volume.low)} sold, ${formatNumber(volume.high)} bought`)}${risk === null ? '' : fact('Risk', html`<span title="${risk.why}">${RISKS[risk.level] ?? RISKS.high}</span>`)}</div><p class="trade-alert-why">${alert.reason}</p></div>${actions}</div>`;
}

// alerts: those that came since the player last put one away, the newest first. '' without any.
export function alertBanner(alerts, now) {
  if (!Array.isArray(alerts) || alerts.length === 0) return '';
  const [{ alert }] = alerts;
  const more = alerts.length > 1 ? html`<button type="button" class="btn btn-sm" data-action="trade-alert-list">${formatNumber(alerts.length - 1)} more</button>` : '';
  return html`<div class="note-box trade-alert-banner" role="status">${tradeAlert(alert, now, html`<div class="trade-alert-actions"><button type="button" class="btn btn-sm btn-primary" data-action="trade-alert-open" data-item="${alert.itemId}">Details</button>${more}<button type="button" class="btn btn-sm" data-action="dismiss-trade-alert">Dismiss</button></div>`)}</div>`;
}

const EMPTY = 'None since PvMCore was started. An alert also shows up here and on top of the page you are on.';
export const recentAlerts = (alerts, now) => html`<section class="card getrade-alerts"><h2 class="card-title">Recent alerts</h2>${
  alerts.length === 0 ? html`<p class="getrade-hint">${EMPTY}</p>` : alerts.map((alert) => tradeAlert(alert, now, html`<div class="trade-alert-actions"><button type="button" class="btn btn-sm" id="alert-item-${alert.key}" data-action="trading-pick" data-item="${alert.itemId}">Details</button></div>`))
}</section>`;

// The banner after an event of the trading desk. shown: those there are. payload: { accountId, alert }. accountId: the account in use.
const KEPT = 20;
export function alertsAfter(shown, payload, accountId) {
  if (accountId === null || payload?.accountId !== accountId || typeof payload.alert?.key !== 'string') return shown;
  return [payload, ...shown].slice(0, KEPT);
}

// The banner once there are offers for itemIds in the game. Those that said to buy one of them go, since the player did. A price
// that falls is told of all the same.
const TO_BUY = ['flip', 'steady'];
export function alertsLeft(shown, itemIds) {
  if (!Array.isArray(itemIds)) return shown;
  const left = shown.filter(({ alert }) => !(TO_BUY.includes(alert.kind) && itemIds.includes(alert.itemId)));
  return left.length === shown.length ? shown : left; // the same list redraws nothing
}
