// The price chart is an SVG string, so the tests read the markup.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { priceChart } from '../../../src/renderer/components/priceChart.js';
import { toString } from '../../../src/renderer/html.js';
import { HOUR, NOW } from '../views/samples.js';

const point = (ago, avgLowPrice, avgHighPrice) => ({ timestamp: (NOW - ago) / 1000, avgLowPrice, avgHighPrice, lowPriceVolume: 1, highPriceVolume: 1 });
const draw = (points) => toString(priceChart({ points }, NOW));
const paths = (markup) => [...markup.matchAll(/<path class="getrade-line (is-\w+)" d="([^"]*)"/g)].map((match) => [match[1], match[2]]);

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
