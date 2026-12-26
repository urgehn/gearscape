// The price chart is an SVG string, so the tests read the markup.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { priceChart } from '../../../src/renderer/components/priceChart.js';
import { toString } from '../../../src/renderer/html.js';
import { sheetRules, valueIn } from '../styles.js';
import { HOUR, NOW } from '../views/samples.js';

const point = (ago, avgLowPrice, avgHighPrice) => ({ timestamp: (NOW - ago) / 1000, avgLowPrice, avgHighPrice, lowPriceVolume: 1, highPriceVolume: 1 });
const draw = (points) => toString(priceChart({ points }, NOW));
const paths = (markup) => [...markup.matchAll(/<path class="getrade-line (is-\w+)" d="([^"]*)"/g)].map((match) => [match[1], match[2]]);

// The whole chart of GE Trading, which knows of no purchase.
const PLAIN = [
  '<div class="getrade-legend"><span class="getrade-key is-low">Buy (low)</span><span class="getrade-key is-high">Sell (high)</span><span>3 points, latest 1 h ago</span></div>',
  '<svg class="getrade-svg" viewBox="0 0 600 170" role="img" aria-label="Buy and sell prices, from 100 to 200 gp">',
  '<line class="getrade-grid" x1="56" x2="592" y1="10" y2="10"/>',
  '<text class="getrade-axis" x="50" y="14" text-anchor="end">200</text>',
  '<line class="getrade-grid" x1="56" x2="592" y1="150" y2="150"/>',
  '<text class="getrade-axis" x="50" y="154" text-anchor="end">100</text>',
  '<path class="getrade-line is-low" d="M56 150L234.7 115L592 80"/>',
  '<path class="getrade-line is-high" d=""/>',
  '<circle class="getrade-dot is-high" cx="56" cy="80" r="4"/>',
  '<circle class="getrade-dot is-high" cx="592" cy="10" r="4"/>',
  '<text class="getrade-axis" x="56" y="166">4 h ago</text>',
  '<text class="getrade-axis" x="592" y="166" text-anchor="end">1 h ago</text>',
  '<rect class="getrade-strip" x="0" y="10" width="178.7" height="140"><title>4 h ago: buy 100 gp, sell 150 gp</title></rect>',
  '<rect class="getrade-strip" x="145.4" y="10" width="178.7" height="140"><title>3 h ago: buy 125 gp</title></rect>',
  '<rect class="getrade-strip" x="502.7" y="10" width="178.7" height="140"><title>1 h ago: buy 150 gp, sell 200 gp</title></rect>',
  '</svg>',
].join('');

describe('priceChart', () => {
  afterEach(() => vi.restoreAllMocks());

  it('draws a line for each side on one scale, the lowest at the bottom', () => {
    const markup = draw([point(2 * HOUR, 100, 150), point(HOUR, 150, 200)]);
    const [[, low], [, high]] = paths(markup);
    expect(paths(markup).map(([side]) => side)).toEqual(['is-low', 'is-high']);
    expect(low).toBe('M56 150L592 80');
    expect(high).toBe('M56 80L592 10');
    expect(markup).toContain('>200<');
    expect(markup).toContain('>100<');
    expect(markup).toContain('2 points');
    expect(markup).toContain('1 h ago');
    expect(markup).toContain('Buy (low)');
    expect(markup).toContain('Sell (high)');
  });

  it('draws the same chart to the letter for a view that has no purchase to show', () => {
    const points = [point(4 * HOUR, 100, 150), point(3 * HOUR, 125, null), point(HOUR, 150, 200)];
    expect(draw(points)).toBe(PLAIN);
    expect(toString(priceChart({ points }, NOW, { average: null, bought: [] }))).toBe(PLAIN);
  });

  it('reads no clock', () => {
    const clock = vi.spyOn(Date, 'now');
    draw([point(HOUR, 100, 150)]);
    expect(clock).not.toHaveBeenCalled();
  });

  it.each([
    ['a single point', [point(HOUR, 100, 150)]],
    ['a flat series', [point(2 * HOUR, 100, 100), point(HOUR, 100, 100)]],
    ['fractions', [point(2 * HOUR, 0.5, 1.25), point(HOUR, 0.75, 1.5)]],
    ['prices beyond 2^31', [point(2 * HOUR, 3000000000, 4000000000), point(HOUR, 3100000000, 4100000000)]],
  ])('draws %s without NaN', (_what, points) => {
    const markup = draw(points);
    expect(markup).toContain('<svg');
    expect(markup).not.toMatch(/NaN|Infinity|="-/);
  });

  it('marks a lone price with a dot and breaks the line where a price is missing', () => {
    expect(draw([point(HOUR, 100, 150)]).match(/<circle/g)).toHaveLength(2);
    const [[, low]] = paths(draw([100, 100, null, 100, 100].map((price, i) => point((5 - i) * HOUR, price, 150))));
    expect(low.match(/M/g)).toHaveLength(2);
  });

  it.each([[[]], [[point(HOUR, null, null)]]])('says there were no trades for %j', (points) => {
    expect(draw(points)).toContain('No recent trades');
    expect(draw(points)).not.toContain('<svg');
  });

  it('tells loading and failure apart from no trades', () => {
    expect(toString(priceChart(undefined, NOW))).toContain('Loading');
    for (const answer of [null, { error: 'unavailable' }, {}]) {
      const markup = toString(priceChart(answer, NOW));
      expect(markup).toContain('load the chart');
      expect(markup).not.toContain('No recent trades');
    }
  });
});

// What the player paid, laid over the prices. A purchase has a day and no time, on the clock of this computer.
describe('priceChart with what was paid', () => {
  const at = (date, hour = 12) => new Date(2026, 9, date, hour).getTime();
  const on = (time, low, high) => point(NOW - time, low, high);
  const WEEK = [on(at(6), 100, 150), on(at(10), 150, 200)];
  const drawPaid = (paid, points = WEEK) => toString(priceChart({ points }, NOW, paid));
  const lineAt = (markup) => markup.match(/<line class="getrade-paid" x1="56" x2="592" y1="([\d.]+)" y2="\1"\/>/)?.[1];
  const marks = (markup) => [...markup.matchAll(/<path class="getrade-bought" d="M([\d.]+) ([\d.]+)m[^"]*"><title>([^<]*)<\/title>/g)].map((match) => [Number(match[1]), Number(match[2]), match[3]]);
  const axis = (markup) => [...markup.matchAll(/<text class="getrade-axis" x="50"[^>]*>([^<]*)/g)].map((match) => match[1]);

  it('draws a dashed line with its price at the average paid', () => {
    const markup = drawPaid({ average: 120, bought: [] });
    expect(lineAt(markup)).toBe('122'); // a fifth of the way up from 150 to 10
    expect(markup).toContain('>Average paid 120</text>');
    expect(markup).toContain('aria-label="Buy and sell prices, from 100 to 200 gp, average paid 120 gp"');
    expect(valueIn(sheetRules('ge-trading.css').find(({ selectors }) => selectors.includes('.getrade-paid')), 'stroke-dasharray')).toBeDefined();
  });

  it('makes room for an average far under or over the market', () => {
    const under = drawPaid({ average: 50, bought: [] });
    expect(lineAt(under)).toBe('150');
    expect(paths(under)).toEqual([['is-low', 'M56 103.3L592 56.7'], ['is-high', 'M56 56.7L592 10']]);
    expect(axis(under)).toEqual(['200', '50']);
    // What is said of the market stays the market's.
    expect(under).toContain('prices, from 100 to 200 gp');

    const over = drawPaid({ average: 300, bought: [] });
    expect(lineAt(over)).toBe('10');
    expect(axis(over)).toEqual(['300', '100']);
  });

  it('marks a purchase in the middle of its day, at its price', () => {
    const markup = drawPaid({ average: null, bought: [{ price: 125, day: '2026-10-08' }] });
    expect(marks(markup)).toEqual([[324, 115, 'Bought 8 Oct 2026 at 125 gp']]);
    expect(markup).toContain('<span class="getrade-key is-bought">You bought</span>');
    expect(markup).toContain('from 100 to 200 gp, 1 purchase marked"');
    expect(markup).not.toContain('getrade-paid');
    expect(markup).not.toContain('Average paid');
  });

  it('makes room for a purchase far under the market', () => {
    const markup = drawPaid({ average: null, bought: [{ price: 25, day: '2026-10-08' }, { price: 200, day: '2026-10-09' }] });
    expect(marks(markup).map(([x, y]) => [x, y])).toEqual([[324, 150], [458, 10]]);
    expect(axis(markup)).toEqual(['200', '25']);
    expect(markup).toContain('2 purchases marked');
  });

  it('draws a purchase on the day of the first and of the last point, inside the plot', () => {
    const points = [on(at(6, 18), 100, 150), on(at(10, 6), 150, 200)];
    const markup = drawPaid({ average: null, bought: [{ price: 100, day: '2026-10-06' }, { price: 200, day: '2026-10-10' }] }, points);
    expect(marks(markup).map(([x]) => x)).toEqual([56, 592]);
    expect(markup).not.toContain('Bought before');
    expect(markup).not.toContain('Bought after');
  });

  it('says a purchase outside the points in words, and lets it move nothing', () => {
    const before = drawPaid({ average: null, bought: [{ price: 5, day: '2026-10-05' }] });
    expect(before).toContain('<span>Bought before the first point</span>');
    expect(before).not.toContain('Bought after');
    const after = drawPaid({ average: null, bought: [{ price: 5, day: '2026-10-11' }] });
    expect(after).toContain('<span>Bought after the latest point</span>');
    expect(after).not.toContain('Bought before');
    for (const markup of [before, after]) {
      expect(marks(markup)).toEqual([]);
      expect(markup).not.toContain('You bought');
      expect(axis(markup)).toEqual(['200', '100']);
    }
  });

  // Gear that seldom trades has its first point days into the period: a purchase from the days before is inside it.
  it('says of no purchase that it was before the period, which the points do not tell', () => {
    const markup = drawPaid({ average: null, bought: [{ price: 120, day: '2026-10-01' }] }, [on(at(6), 100, 150), on(at(8), 110, 150), on(at(10), 150, 200)]);
    expect(markup).toContain('<span>Bought before the first point</span>');
    expect(markup).not.toMatch(/period/);
  });

  it('keeps the strips on top, and the strip over a purchase says it', () => {
    const markup = drawPaid({ average: 125, bought: [{ price: 125, day: '2026-10-10' }] });
    expect(markup.lastIndexOf('getrade-paid')).toBeLessThan(markup.indexOf('getrade-strip'));
    expect(markup.lastIndexOf('getrade-bought')).toBeLessThan(markup.indexOf('getrade-strip'));
    const strips = [...markup.matchAll(/<rect class="getrade-strip"[^>]*><title>[^:]* ago: ([^<]*)/g)].map((match) => match[1]);
    expect(strips).toEqual(['buy 100 gp, sell 150 gp', 'buy 150 gp, sell 200 gp. Bought 10 Oct 2026 at 125 gp']);
  });

  // A letter of the label is at most 6.5 wide; it reaches 9 over its line of writing and 3 under it.
  it('keeps the label inside the plot and off the purchases, wherever the average lies', () => {
    const points = [on(at(6), 1000, 1500), on(at(8), 1200, 1400), on(at(10), 1500, 2000)];
    for (const bought of [[6], [10], [6, 10], [6, 8, 10]]) {
      for (let average = 100; average <= 4000; average += 50) {
        const markup = drawPaid({ average, bought: bought.map((date) => ({ price: average, day: `2026-10-${String(date).padStart(2, '0')}` })) }, points);
        const [, x, y, anchor, text] = markup.match(/<text class="getrade-paid-label" x="([\d.]+)" y="([\d.]+)" text-anchor="(\w+)">([^<]*)/);
        const width = text.length * 6.5;
        const box = { left: anchor === 'end' ? x - width : Number(x), top: y - 9, bottom: Number(y) + 3 };
        const said = `${average} bought on ${bought}`;
        expect(box.left, said).toBeGreaterThanOrEqual(56);
        expect(box.left + width, said).toBeLessThanOrEqual(592);
        expect(box.top, said).toBeGreaterThanOrEqual(0);
        expect(box.bottom, said).toBeLessThanOrEqual(153); // the times under the plot begin at 157
        const covered = marks(markup).filter(([cx, cy]) => cx + 5 > box.left && cx - 5 < box.left + width && cy + 5 > box.top && cy - 5 < box.bottom);
        expect(covered, said).toEqual([]);
      }
    }
  });

  it('moves the label to the other end where a purchase lies beside the line', () => {
    const near = [{ price: 128, day: '2026-10-10' }, { price: 112, day: '2026-10-10' }];
    expect(drawPaid({ average: 120, bought: [] })).toContain('text-anchor="end">Average paid');
    expect(drawPaid({ average: 120, bought: near })).toContain('text-anchor="start">Average paid');
  });

  it.each([
    ['a single point', [on(at(10), 100, 150)], 120],
    ['a flat series bought at its price', [on(at(8), 100, 100), on(at(10), 100, 100)], 100],
    ['a flat series bought at another price', [on(at(8), 100, 100), on(at(10), 100, 100)], 40],
    ['something that cost nothing', [on(at(8), 100, 100), on(at(10), 100, 100)], 0],
    ['prices beyond 2^31', [on(at(8), 3000000000, 4000000000), on(at(10), 3100000000, 4100000000)], 2900000000.5],
  ])('draws %s without NaN', (_what, points, average) => {
    const markup = drawPaid({ average, bought: [{ price: average, day: '2026-10-10' }] }, points);
    expect(marks(markup)).toHaveLength(1);
    expect(lineAt(markup)).toBeDefined();
    expect(markup).not.toMatch(/NaN|Infinity|="-/);
  });
});
