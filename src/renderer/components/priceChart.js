// The price history of one item as an inline SVG: what it sold for (low, the buy side) and what it
// was bought for (high, the sell side) on one scale, and over them what the player paid where that is
// given. Nothing is kept and no clock is read: the series and the time come in.
import { dayWords, formatAge, formatGp, formatNumber } from '../../shared/format.js';
import { dayOf, timeOfDay } from '../../shared/portfolio/days.js';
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

// How wide a letter of the label is taken to be: a little more than it is, as no text is measured here.
const LETTER = 6.5;

// The dashed line at the average paid, and its label. The label stands at the end and on the side of the line
// where it covers the fewest purchases, and then the fewest prices. The left end of the plot is free: what
// the axis says stands outside it. marks, prices: the [x, y] of each.
function averageLine(average, at, marks, prices) {
  const words = `Average paid ${formatGp(average)}`;
  const half = (words.length * LETTER) / 2;
  const covered = (spots, { middle, base }) => spots.filter(([x, y]) => Math.abs(x - middle) < half + 5 && Math.abs(y - (base - 3)) < 11).length;
  const [label] = [{ x: PLOT.right, anchor: 'end', middle: PLOT.right - half }, { x: PLOT.left + 4, anchor: 'start', middle: PLOT.left + 4 + half }]
    .flatMap((end) => [{ ...end, base: rounded(at - 9) }, { ...end, base: rounded(at + 17) }])
    .filter(({ base }) => base >= PLOT.top && base <= PLOT.bottom)
    .toSorted((a, b) => covered(marks, a) - covered(marks, b) || covered(prices, a) - covered(prices, b));
  return html`<line class="getrade-paid" x1="${PLOT.left}" x2="${PLOT.right}" y1="${at}" y2="${at}"/><text class="getrade-paid-label" x="${label.x}" y="${label.base}" text-anchor="${label.anchor}">${words}</text>`;
}

// series: what geTrading.series() answered, or undefined while it is asked for. average: what one cost the
// player on average, or null. bought: the purchases, by the day alone. One the points do not reach is said in
// words and leaves the scale as it is. Those words go by the points: gear that seldom trades can have its first
// one long after the period began.
export function priceChart(series, now, { average = null, bought = [] } = {}) {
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
  const [firstDay, lastDay] = [first, last].map((timestamp) => dayOf(timestamp * 1000));
  const reached = bought.filter(({ day }) => day >= firstDay && day <= lastDay);
  const paid = [...(Number.isFinite(average) ? [average] : []), ...reached.map(({ price }) => price)];
  const lowest = Math.min(min, ...paid);
  const highest = Math.max(max, ...paid);
  const x = (timestamp) => place(timestamp, first, last, PLOT.left, PLOT.right);
  const y = (price) => place(price, lowest, highest, PLOT.bottom, PLOT.top);

  // The middle of the day, as its time is not known; the points may begin after it or end before it.
  const marks = reached.map(({ price, day }) => ({
    spot: [x(Math.min(last, Math.max(first, timeOfDay(day, 'noon') / 1000))), y(price)],
    said: `Bought ${dayWords(day)} at ${formatNumber(price)} gp`,
  }));

  // A strip per point that says its prices under the pointer. It lies over the marks, so the one the pointer
  // meets there says the purchase too.
  const width = rounded((PLOT.right - PLOT.left) / points.length);
  const leftOf = (point) => rounded(Math.max(0, x(point.timestamp) - width / 2));
  const under = marks.map(({ spot: [at] }) => points.findLast((point) => leftOf(point) <= at && at <= leftOf(point) + width));
  const strips = points.map((point) => {
    const added = marks.filter((_mark, i) => under[i] === point).map((mark) => `. ${mark.said}`);
    const said = SIDES.filter(({ key }) => Number.isFinite(point[key])).map(({ key, word }) => `${word} ${formatNumber(point[key])} gp`);
    return html`<rect class="getrade-strip" x="${leftOf(point)}" y="${PLOT.top}" width="${width}" height="${PLOT.bottom - PLOT.top}"><title>${formatAge(point.timestamp * 1000, now)}: ${said.join(', ')}${added}</title></rect>`;
  });
  const axis = [highest, ...(highest === lowest ? [] : [lowest])].map((price) => html`<line class="getrade-grid" x1="${PLOT.left}" x2="${PLOT.right}" y1="${y(price)}" y2="${y(price)}"/><text class="getrade-axis" x="${PLOT.left - 6}" y="${y(price) + 4}" text-anchor="end">${formatGp(price)}</text>`);
  const times = html`<text class="getrade-axis" x="${PLOT.left}" y="${HEIGHT - 4}">${points.length > 1 ? formatAge(first * 1000, now) : ''}</text><text class="getrade-axis" x="${PLOT.right}" y="${HEIGHT - 4}" text-anchor="end">${formatAge(last * 1000, now)}</text>`;
  const legend = SIDES.map(({ tone, label }) => html`<span class="getrade-key ${tone}">${label}</span>`);
  const count = `${formatNumber(points.length)} ${points.length === 1 ? 'point' : 'points'}`;
  const purchases = [
    marks.length > 0 && html`<span class="getrade-key is-bought">You bought</span>`,
    bought.some(({ day }) => day < firstDay) && html`<span>Bought before the first point</span>`,
    bought.some(({ day }) => day > lastDay) && html`<span>Bought after the latest point</span>`,
  ];

  const prices = points.flatMap((point) => SIDES.filter(({ key }) => Number.isFinite(point[key])).map(({ key }) => [x(point.timestamp), y(point[key])]));
  const averagePaid = Number.isFinite(average) && averageLine(average, y(average), marks.map(({ spot }) => spot), prices);
  const diamonds = marks.map(({ spot, said }) => html`<path class="getrade-bought" d="M${spot[0]} ${spot[1]}m0-5l5 5-5 5-5-5z"><title>${said}</title></path>`);
  const told = [
    `Buy and sell prices, from ${formatGp(min)} to ${formatGp(max)} gp`,
    averagePaid && `average paid ${formatGp(average)} gp`,
    marks.length > 0 && `${formatNumber(marks.length)} ${marks.length === 1 ? 'purchase' : 'purchases'} marked`,
  ].filter(Boolean).join(', ');

  return html`<div class="getrade-legend">${legend}${purchases}<span>${count}, latest ${formatAge(last * 1000, now)}</span></div><svg class="getrade-svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${told}">${axis}${SIDES.map((side) => sideOf(points, side, x, y))}${averagePaid}${diamonds}${times}${strips}</svg>`;
}
