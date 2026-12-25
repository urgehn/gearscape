// The price history of one item as an inline SVG: what it sold for (low, the buy side) and what it
// was bought for (high, the sell side) on one scale. Nothing is kept and no clock is read: the
// series and the time come in.
import { formatAge, formatGp, formatNumber } from '../../shared/format.js';
import { html } from '../html.js';

const WIDTH = 600;
const HEIGHT = 170;
const PLOT = Object.freeze({ left: 56, right: 592, top: 10, bottom: 150 });
const SIDES = Object.freeze([
  Object.freeze({ key: 'avgLowPrice', tone: 'is-low', label: 'Buy (low)', word: 'buy' }),
  Object.freeze({ key: 'avgHighPrice', tone: 'is-high', label: 'Sell (high)', word: 'sell' }),
]);

const note = (text) => html`<div class="getrade-chart-note">${text}</div>`;
const rounded = (n) => Math.round(n * 10) / 10;

// Where value stands between from and to; the middle where there is no range.
const place = (value, min, max, from, to) => rounded(max === min ? (from + to) / 2 : from + ((value - min) / (max - min)) * (to - from));

// One side: a line broken where a price is missing, and a dot for a price with none beside it.
function sideOf(points, { key, tone }, x, y) {
  const runs = [[]];
  for (const point of points) {
    if (Number.isFinite(point[key])) runs.at(-1).push(`${x(point.timestamp)} ${y(point[key])}`);
    else runs.push([]);
  }
  const drawn = runs.filter((run) => run.length > 0);
  const line = drawn.filter((run) => run.length > 1).map((run) => `M${run.join('L')}`).join('');
  const dots = drawn.filter((run) => run.length === 1).map(([at]) => {
    const [cx, cy] = at.split(' ');
    return html`<circle class="getrade-dot ${tone}" cx="${cx}" cy="${cy}" r="4"/>`;
  });
  return html`<path class="getrade-line ${tone}" d="${line}"/>${dots}`;
}

// series: what geTrading.series() answered, or undefined while it is asked for.
export function priceChart(series, now) {
  if (series === undefined) return note('Loading the chart.');
  if (!Array.isArray(series?.points)) return note('Couldn\u2019t load the chart. Try again in a moment.');
  const points = series.points.filter((point) => SIDES.some(({ key }) => Number.isFinite(point[key])));
  if (points.length === 0) return note('No recent trades in this period.');

  let min = Infinity;
  let max = -Infinity;
  for (const point of points) {
    for (const { key } of SIDES) {
      if (!Number.isFinite(point[key])) continue;
      min = Math.min(min, point[key]);
      max = Math.max(max, point[key]);
    }
  }
  const first = points[0].timestamp;
  const last = points.at(-1).timestamp;
  const x = (timestamp) => place(timestamp, first, last, PLOT.left, PLOT.right);
  const y = (price) => place(price, min, max, PLOT.bottom, PLOT.top);

  // A strip per point that says its prices under the pointer.
  const width = rounded((PLOT.right - PLOT.left) / points.length);
  const strips = points.map((point) => {
    const said = SIDES.filter(({ key }) => Number.isFinite(point[key])).map(({ key, word }) => `${word} ${formatNumber(point[key])} gp`);
    return html`<rect class="getrade-strip" x="${rounded(Math.max(0, x(point.timestamp) - width / 2))}" y="${PLOT.top}" width="${width}" height="${PLOT.bottom - PLOT.top}"><title>${formatAge(point.timestamp * 1000, now)}: ${said.join(', ')}</title></rect>`;
  });
  const axis = [max, ...(max === min ? [] : [min])].map((price) => html`<line class="getrade-grid" x1="${PLOT.left}" x2="${PLOT.right}" y1="${y(price)}" y2="${y(price)}"/><text class="getrade-axis" x="${PLOT.left - 6}" y="${y(price) + 4}" text-anchor="end">${formatGp(price)}</text>`);
  const times = html`<text class="getrade-axis" x="${PLOT.left}" y="${HEIGHT - 4}">${points.length > 1 ? formatAge(first * 1000, now) : ''}</text><text class="getrade-axis" x="${PLOT.right}" y="${HEIGHT - 4}" text-anchor="end">${formatAge(last * 1000, now)}</text>`;
  const legend = SIDES.map(({ tone, label }) => html`<span class="getrade-key ${tone}">${label}</span>`);
  const count = `${formatNumber(points.length)} ${points.length === 1 ? 'point' : 'points'}`;

  return html`<div class="getrade-legend">${legend}<span>${count}, latest ${formatAge(last * 1000, now)}</span></div><svg class="getrade-svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Buy and sell prices, from ${formatGp(min)} to ${formatGp(max)} gp">${axis}${SIDES.map((side) => sideOf(points, side, x, y))}${times}${strips}</svg>`;
}
