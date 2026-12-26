// The price history of the item that is open, with what the player bought of it, through the chart of GE Trading. It is asked
// for when the item is opened, and again for another period.
import { dayWords } from '../../../shared/format.js';
import { dayOf } from '../../../shared/portfolio/days.js';
import { moveOf, priceNear } from '../../../shared/portfolio/trend.js';
import { html } from '../../html.js';
import { priceChart } from '../priceChart.js';
import { changeValue } from './change.js';
import { shortDay } from './words.js';

export const RANGES = Object.freeze(['30d', '6m', '1y']);

const isBuy = ({ side, day, counts }) => side === 'buy' && day !== null && counts > 0;
const firstDayOf = (points) => dayOf(points.find(({ avgHighPrice, avgLowPrice }) => (avgHighPrice ?? avgLowPrice) !== null)?.timestamp * 1000);

// How the market moved since the gear was first seen, where it is not known what was paid: no gain of the player's, and it
// says so.
function marketMove(item, points, today) {
  if (item.qty === 0 || item.cost?.known !== 0 || item.sale === null || !item.use?.first) return '';
  const change = moveOf(priceNear(points, item.use.first), { high: item.sale.buyBack, low: item.sale.sell });
  if (change === null) return '';
  return html`<p class="gear-hint">Market price since GearScape first saw it on ${shortDay(item.use.first, today)}: ${changeValue(change)}. Not what you gained: what you paid is unknown.</p>`;
}

// chart: { key, id, lookback, series } of the state, series undefined while it is asked for.
export function chartBody(chart, item, { now, today }) {
  if (chart === undefined) return html`<div class="getrade-chart-note">Choose a period to load the chart.</div>`;
  const { series } = chart;
  const points = Array.isArray(series?.points) ? series.points : [];
  const first = points.length === 0 ? null : firstDayOf(points);
  const bought = item.history.filter(isBuy).map(({ price, day }) => ({ price, day }));
  const reached = first === null ? bought : bought.filter(({ day }) => day >= first);
  const early = bought.length > reached.length ? html`<p class="gear-hint">The chart goes back to ${dayWords(first)}; you bought it before that.</p>` : '';
  return html`${priceChart(series, now, { average: item.cost?.average ?? null, bought: reached })}${early}${points.length === 0 ? '' : marketMove(item, points, today)}`;
}

export function chartPart(chart, item, times) {
  const ranges = RANGES.map((range) => html`<button type="button" class="btn btn-sm${range === chart?.lookback ? ' btn-primary' : ''}" id="gear-range-${range}" data-action="gear-range" data-lookback="${range}" aria-pressed="${String(range === chart?.lookback)}">${range}</button>`);
  return html`<div class="getrade-ranges" role="group" aria-label="Period of the chart">${ranges}</div><div id="gear-chart-body">${chartBody(chart, item, times)}</div>`;
}

const chartOf = ({ gearChart }, { key }) => (gearChart?.key === key ? gearChart : undefined);

export function chartCard(item, state, { today }) {
  if (item.chart === null) return '';
  return html`<section class="card gear-chart-card"><h2 class="card-title">Price</h2><div id="gear-chart">${chartPart(chartOf(state, item), item, { now: state.now, today })}</div></section>`;
}
