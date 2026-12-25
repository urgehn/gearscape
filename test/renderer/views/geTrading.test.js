// The GE Trading view. Views render to HTML strings, so the tests read the markup.
import { describe, expect, it, vi } from 'vitest';
import { navList, navViews } from '../../../src/renderer/frame.js';
import { toString } from '../../../src/renderer/html.js';
import geTrading, { ROWS_SHOWN } from '../../../src/renderer/views/geTrading.js';
import { VIEWS } from '../../../src/renderer/views/index.js';
import { TRADING_DEFAULTS } from '../../../src/shared/trading/prefs.js';
import { ITEMS, manyItems, tradingAnswer } from './geTradingSamples.js';
import { HOUR, MINUTE, NOW, fakeContext } from './samples.js';

const draw = (data, state = {}) => toString(geTrading.render(data, { now: NOW, ...state }));
const shownIds = (markup) => [...markup.matchAll(/<tr class="getrade-row[^"]*" data-item="(\d+)"/g)].map((match) => Number(match[1]));
const rowOf = (markup, id) => markup.slice(markup.indexOf(`data-item="${id}"`), markup.indexOf('</tbody>', markup.indexOf(`data-item="${id}"`)));

describe('what stands in place of the dashboard', () => {
  it('points to connecting an account while there is none', () => {
    const markup = draw(null);
    expect(markup).toContain('once an account is connected');
    expect(markup).not.toContain('getrade-row');
  });

  it('shows the upsell for a locked account', () => {
    const markup = draw({ locked: true });
    expect(markup).toContain('Unlock GE Trading');
    expect(markup).toContain('>Buy</button>');
    expect(markup).not.toContain('Ironman');
  });

  it('tells an ironman that trading is not for them, with no word of buying', () => {
    const markup = draw({ ironman: true });
    expect(markup).toContain('Not available on Ironman accounts');
    expect(markup).not.toMatch(/Unlock|Buy|license|paid/i);
    expect(markup).not.toContain('open-external');
  });

  it('says prices are still coming while none have been fetched', () => {
    const markup = draw(tradingAnswer([], { fetchedAt: null }));
    expect(markup).toContain('No data yet');
    expect(markup).not.toContain('No flips pass');
  });

  it('tells data that has not arrived apart from filters that let nothing through', () => {
    const waiting = draw(tradingAnswer([], { fetchedAt: null }));
    const filtered = draw(tradingAnswer([]));
    const unmapped = draw({ ...tradingAnswer([]), mappingMissing: true });
    for (const markup of [waiting, unmapped]) {
      expect(markup).toContain('have not loaded yet');
      expect(markup).not.toContain('No flips pass your filters');
    }
    expect(filtered).toContain('No flips pass your filters');
    expect(filtered).not.toContain('have not loaded yet');
  });

  it('says nothing passes the filters when there are prices and no rows', () => {
    const markup = draw(tradingAnswer([]));
    expect(markup).toContain('No flips pass your filters');
    expect(markup).toContain('Nothing clears them at these prices. Loosen the filters or try another risk level, then look again.');
    expect(markup).not.toContain('No data yet');
    // The risk level stays in reach, and the prices keep their age.
    expect(markup).toContain('data-input="trading-risk"');
    expect(markup).toContain('3 min ago');
  });
});

describe('the dashboard', () => {
  const data = tradingAnswer(ITEMS);

  it('lists the picks in the engine order, the best marked, not by spread', () => {
    const markup = draw(data);
    expect(shownIds(markup)).toEqual(data.rows.map((row) => row.id));
    // The widest spread is the thin item, which the engine does not rank first.
    expect(shownIds(markup)[0]).not.toBe(12);
    expect(markup).toContain(`<tr class="getrade-row is-top" data-item="${data.rows[0].id}">`);
    expect(markup).toContain('#1</span>');
  });

  it('does not mark a pick of low confidence as one of the best', () => {
    expect(data.rows.findIndex((row) => row.id === 12)).toBeLessThan(3);
    expect(data.rows.find((row) => row.id === 12).confidence).toBe('low');
    expect(draw(data)).toContain('<tr class="getrade-row" data-item="12">');
  });

  it('headlines the first row as the top pick only where its confidence is not low', () => {
    expect(data.rows[0].confidence).not.toBe('low');
    for (const confidence of ['high', 'medium']) {
      const markup = draw({ ...data, rows: [{ ...data.rows[0], confidence }] });
      expect(markup).toContain('Top pick, per cycle');
      expect(markup).toMatch(/<div class="stat-val gold">/);
    }
    const weak = draw({ ...data, rows: data.rows.map((row) => ({ ...row, confidence: 'low' })) });
    expect(weak).not.toContain('Top pick');
    expect(weak).not.toContain('stat-val gold');
    expect(weak).toContain('Best available, per cycle');
    expect(weak).toContain('Low confidence');
    expect(weak).not.toContain('is-top');
  });

  // The averages as a whole are current, but this item did not trade, on one side or on both, in those
  // five minutes.
  describe('with an item that has no 5-minute average of its own', () => {
    const best = ITEMS.find((item) => item.id === data.rows[0].id);
    const lacking = (lacks, options) => tradingAnswer(ITEMS.map((item) => (item === best ? { ...item, lacks } : item)), options);

    it('neither headlines nor marks it, and says which price could not be checked', () => {
      for (const [lacks, price] of [['sell', 'sell price'], ['buy', 'buy price'], ['both', 'prices']]) {
        const markup = draw(lacking(lacks));
        const own = rowOf(markup, best.id);
        expect(shownIds(markup).at(-1)).toBe(best.id);
        expect(markup).toContain('Top pick, per cycle');
        expect(markup.slice(0, markup.indexOf('getrade-row'))).not.toContain(best.name);
        expect(markup).toContain(`<tr class="getrade-row" data-item="${best.id}">`);
        expect(own).toContain('<span class="badge badge-muted">Low</span>');
        expect(own).toContain(`Watch out</span> no recent 5-min average to check the ${price} against`);
      }
    });

    // Its price is held to nothing, so it would often win the orders by profit and by ROI.
    it('comes after the items that have both in every order that can be chosen', () => {
      const items = [...ITEMS.slice(0, 2), { ...ITEMS[2], ageMs: 0, lacks: 'sell' }, { ...ITEMS[2], id: 13, name: 'Thinner relic', high: 2500000, ageMs: 0, lacks: 'both' }];
      const answer = tradingAnswer(items);
      const [relic, thinner, ...checked] = answer.rows.toSorted((a, b) => b.roi - a.roi);
      expect([relic.id, thinner.id]).toEqual([12, 13]);
      for (const tradingSort of ['best', 'profit', 'roi', 'fresh']) {
        const shown = shownIds(draw(answer, { tradingSort }));
        expect(shown.slice(0, 2).toSorted(), tradingSort).toEqual(checked.map((row) => row.id).toSorted());
        expect(shown.slice(2), tradingSort).toEqual([12, 13]);
      }
    });

    it('calls it the best available and no top pick where nothing else is listed', () => {
      const markup = draw(tradingAnswer([{ ...best, lacks: 'sell' }]));
      expect(markup).toContain('Best available, per cycle');
      expect(markup).toContain('Low confidence');
      expect(markup).not.toMatch(/Top pick|is-top/);
    });

    it('is still found by its name, and stays on screen while it is watched or its chart is open', () => {
      const items = [...manyItems(ROWS_SHOWN + 5), { ...best, lacks: 'sell' }];
      expect(shownIds(draw(tradingAnswer(items)))).not.toContain(best.id);
      expect(shownIds(draw(tradingAnswer(items), { tradingSearch: best.name }))).toEqual([best.id]);
      expect(shownIds(draw(tradingAnswer(items, { watched: [best.id] })))).toContain(best.id);
      expect(shownIds(draw(tradingAnswer(items), { chart: { id: best.id, lookback: '24h' } }))).toContain(best.id);
    });

    it('explains the place and the confidence in the head of the table', () => {
      const headOf = (title) => draw(data).match(new RegExp(`<th title="([^"]*)">${title}</th>`))?.[1];
      expect(headOf('Rank')).toBe('Best first. Items without recent 5-minute averages of their own come last');
      expect(headOf('Confidence')).toContain('Low where an item has no recent 5-minute averages of its own');
    });
  });

  it('says the volumes are still loading, and headlines no row meanwhile', () => {
    const partial = tradingAnswer(ITEMS, { volumesAt: null });
    const markup = draw(partial);
    expect(markup).toContain('Trade volumes are still loading');
    expect(shownIds(markup)).toHaveLength(3);
    expect(markup).not.toMatch(/Top pick|Best available|No data yet|No flips pass/);
    // With nothing listed, that is still what is said: not that the filters let nothing through.
    const empty = draw(tradingAnswer([], { volumesAt: null }));
    expect(empty).toContain('Trade volumes are still loading');
    expect(empty).not.toMatch(/No data yet|No flips pass/);
    expect(draw(data)).not.toContain('still loading');
    expect(draw(tradingAnswer([]))).not.toContain('still loading');
    expect(draw(tradingAnswer([], { fetchedAt: null, volumesAt: null }))).not.toContain('volumes are still loading');
  });

  // The hourly figures could not be fetched: that is neither loading nor a volume of 0.
  it('says so where the volumes are unavailable, and shows none', () => {
    const answer = tradingAnswer(ITEMS, { volumesAt: null, volumesFailed: true });
    const markup = draw(answer);
    expect(markup).toContain('Trade volumes are unavailable');
    expect(markup).toContain('<div class="stat-label">Hourly volumes</div><div class="stat-val">Unavailable</div>');
    expect(markup).not.toMatch(/still loading|Loading…|Not fetched yet|Top pick|Best available/);
    for (const shown of [markup, draw(tradingAnswer(ITEMS, { volumesAt: null }))]) {
      expect(shownIds(shown)).toHaveLength(3);
      expect(rowOf(shown, 4151)).toContain('<td class="num">Unknown</td>');
      expect(shown).not.toMatch(/0 \/ 0|0\/hr|0 bought/);
    }
  });

  it('does not count no flips where a volume filter has no volumes to go by', () => {
    const prefs = { ...TRADING_DEFAULTS, minVolume: 100 };
    const markup = draw(tradingAnswer(ITEMS, { volumesAt: null, volumesFailed: true, prefs }));
    expect(markup).toContain('<div class="stat-label">Flips found</div><div class="stat-val">Unknown</div>');
    expect(markup).toContain('Your minimum hourly volume hides every item until then.');
    expect(draw(tradingAnswer(ITEMS, { volumesAt: null }))).not.toContain('Your minimum hourly volume');
    expect(draw(tradingAnswer(ITEMS, { prefs }))).not.toMatch(/Your minimum hourly volume|Unknown/);
  });

  it('keeps the order it is handed', () => {
    const reversed = { ...data, rows: data.rows.toReversed() };
    expect(shownIds(draw(reversed))).toEqual(reversed.rows.map((row) => row.id));
  });

  it('shows prices, the net after tax, ROI as a percentage and the confidence of a row', () => {
    const row = data.rows.find((each) => each.id === 4151);
    const markup = rowOf(draw(data), 4151);
    expect(markup).toContain('Abyssal whip');
    expect(markup).toContain(row.buy.toLocaleString('en-US'));
    expect(markup).toContain(row.sell.toLocaleString('en-US'));
    expect(markup).toContain(`>${row.netPerUnit.toLocaleString('en-US')}</td>`);
    expect(markup).toContain(`>${(row.roi * 100).toFixed(1)}%</td>`);
    expect(markup).toMatch(/>(High|Medium|Low)<\/span>/);
  });

  it('says why each row is there and what to be wary of', () => {
    const markup = draw(data);
    for (const row of data.rows) {
      const own = rowOf(markup, row.id);
      for (const line of [...row.reasons, ...row.caveats]) expect(own, `${row.name}: ${line}`).toContain(line);
    }
    expect(data.rows.find((row) => row.id === 12).caveats.length).toBeGreaterThan(0);
    expect(rowOf(markup, 12)).toContain('Watch out');
  });

  it('shows how old the latest prices are and how long ago a row traded', () => {
    const markup = draw(data);
    expect(markup).toContain('Latest prices');
    expect(markup).toContain('>3 min ago<');
    expect(markup).not.toContain('Out of date');
    expect(rowOf(markup, 12)).toContain('40 min ago');
    // Measured against state.now.
    expect(draw(data, { now: NOW + HOUR })).toContain('>1 h ago<');
    expect(rowOf(draw(data, { now: NOW + HOUR }), 12)).toContain('1 h ago');
  });

  it('flags latest prices that are out of date', () => {
    const markup = draw(tradingAnswer(ITEMS, { stale: true, fetchedAt: NOW - 2 * HOUR }));
    expect(markup).toContain('Out of date');
    expect(markup).toContain('chip-old');
    expect(markup).toContain('>2 h ago<');
  });

  it('says so where a trade time is not known', () => {
    const unknown = { ...data, rows: [{ ...data.rows[0], freshness: { highAgeMs: null, lowAgeMs: MINUTE, score: 0.1 } }] };
    expect(draw(unknown)).toContain('Time unknown');
  });

  it('orders by another key only when asked, ties kept in engine order', () => {
    const byRoi = shownIds(draw(data, { tradingSort: 'roi' }));
    expect(byRoi).toEqual(data.rows.toSorted((a, b) => b.roi - a.roi).map((row) => row.id));
    expect(shownIds(draw(data, { tradingSort: 'spread' }))).toEqual(data.rows.map((row) => row.id));
    expect(draw(data)).not.toContain('value="spread"');
  });

  it('shows the first 50 of a long list and says how many there are', () => {
    const long = tradingAnswer(manyItems(80));
    expect(long.rows).toHaveLength(80);
    const markup = draw(long);
    expect(shownIds(markup)).toEqual(long.rows.slice(0, 50).map((row) => row.id));
    expect(markup).toContain('Showing 50 of 80');
  });

  it('keeps a watched row below the cap on screen, with its own rank', () => {
    const long = tradingAnswer(manyItems(80));
    const last = long.rows[79];
    const watched = tradingAnswer(manyItems(80), { watched: [last.id] });
    const markup = draw(watched);
    expect(shownIds(markup)).toHaveLength(51);
    expect(shownIds(markup).at(-1)).toBe(last.id);
    expect(rowOf(markup, last.id)).toContain('#80</span>');
    expect(rowOf(markup, last.id)).toContain('getrade-watch');
  });

  it('narrows to watched items, and offers that only where something is watched', () => {
    expect(draw(data)).not.toContain('data-input="trading-watched"');
    const watched = tradingAnswer(ITEMS, { watched: [4151] });
    expect(draw(watched)).toContain('data-input="trading-watched"');
    expect(shownIds(draw(watched, { watchedOnly: true }))).toEqual([4151]);
    expect(draw(data, { watchedOnly: true })).toContain('No watched items in this list');
  });

  it('keeps the row whose chart is open on screen when it falls below the cap, once', () => {
    const long = tradingAnswer(manyItems(80));
    const below = long.rows[59].id;
    const chart = { id: below, lookback: '24h', series: { loading: true } };
    const markup = draw(long, { chart });
    expect(shownIds(markup)).toEqual([...long.rows.slice(0, 50).map((row) => row.id), below]);
    expect(rowOf(markup, below)).toContain('#60</span>');
    expect(rowOf(markup, below)).toContain('id="trading-chart"');
    // A row that is watched as well is no second row, and a search still decides what is found.
    const watched = { ...long, rows: long.rows.map((row) => (row.id === below ? { ...row, watched: true } : row)) };
    expect(shownIds(draw(watched, { chart })).filter((id) => id === below)).toHaveLength(1);
    expect(shownIds(draw(long, { chart, tradingSearch: long.rows[0].name }))).not.toContain(below);
  });

  it('marks its table as one that scrolls sideways, so that a rewrite keeps its place', () => {
    expect(draw(tradingAnswer(ITEMS))).toContain('<div class="getrade-table" data-sideways>');
  });

  it('finds an item by name, also one below the cap', () => {
    const long = tradingAnswer(manyItems(80));
    const name = long.rows[70].name;
    expect(shownIds(draw(long, { tradingSearch: name.toUpperCase() }))).toEqual([long.rows[70].id]);
    expect(draw(long, { tradingSearch: 'zzz' })).toContain('No item matches');
  });

  it('escapes what the data holds', () => {
    const markup = draw(tradingAnswer([{ id: 1, name: '<img src=x onerror=alert(1)>', low: 100, high: 200, icon: null }]));
    expect(markup).not.toContain('<img src=x');
    expect(markup).toContain('&lt;img src=x');
  });
});

describe('the freshness of the hourly volumes', () => {
  const WARNING = 'Hourly volumes may be out of date';
  const LOADING = 'Trade volumes are still loading';
  const statOf = (markup, label) => markup.match(new RegExp(`<div class="stat-label">${label}</div>.*?<div class="stat-sub">.*?</div>`, 's'))?.[0] ?? '';
  const columnOf = (markup) => markup.match(/<th[^>]*>Traded per hour.*?<\/th>/s)?.[0] ?? '';
  const seen = (markup) => ({
    latestOld: statOf(markup, 'Latest prices').includes('chip-old'),
    volumesOld: statOf(markup, 'Hourly volumes').includes('chip-old'),
    columnOld: columnOf(markup).includes('chip-old'),
    warned: markup.includes(WARNING),
    loading: markup.includes(LOADING),
  });
  const NONE = { latestOld: false, volumesOld: false, columnOld: false, warned: false, loading: false };

  it('shows both ages and no warning while all is fresh', () => {
    const markup = draw(tradingAnswer(ITEMS, { volumesAt: NOW - 7 * MINUTE }));
    expect(seen(markup)).toEqual(NONE);
    expect(statOf(markup, 'Latest prices')).toContain('>3 min ago<');
    expect(statOf(markup, 'Hourly volumes')).toContain('>7 min ago<');
    expect(markup).not.toContain('Out of date');
  });

  it('marks stale latest prices alone', () => {
    const markup = draw(tradingAnswer(ITEMS, { stale: true, fetchedAt: NOW - 2 * HOUR }));
    expect(seen(markup)).toEqual({ ...NONE, latestOld: true });
    expect(statOf(markup, 'Latest prices')).toContain('Out of date');
  });

  it('marks stale hourly volumes in the stat, the column and a warning of their own', () => {
    const markup = draw(tradingAnswer(ITEMS, { volumesStale: true, volumesAt: NOW - 5 * HOUR }));
    expect(seen(markup)).toEqual({ ...NONE, volumesOld: true, columnOld: true, warned: true });
    expect(statOf(markup, 'Hourly volumes')).toContain('>5 h ago<');
    expect(statOf(markup, 'Hourly volumes')).toContain('Out of date');
    expect(columnOf(markup)).toContain('>Out of date</span>');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('The order and the volume filter use it too.');
    // The pick is still ranked and headlined.
    expect(markup).toMatch(/Top pick|Best available/);
  });

  it('reads loading, not stale, while the hourly figures have not arrived', () => {
    for (const volumesStale of [false, true]) {
      const markup = draw(tradingAnswer(ITEMS, { volumesAt: null, volumesStale }));
      expect(seen(markup)).toEqual({ ...NONE, loading: true });
      expect(statOf(markup, 'Hourly volumes')).toContain('Loading…');
    }
  });

  it('reads loading, without throwing, where the answer holds no volumes', () => {
    const data = tradingAnswer(ITEMS);
    delete data.volumes;
    const markup = draw(data);
    expect(seen(markup)).toEqual({ ...NONE, loading: true });
    expect(statOf(markup, 'Hourly volumes')).toContain('Loading…');
  });

  it('shows both marks where both are stale', () => {
    const markup = draw(tradingAnswer(ITEMS, { stale: true, volumesStale: true }));
    expect(seen(markup)).toEqual({ ...NONE, latestOld: true, volumesOld: true, columnOld: true, warned: true });
  });
});

// Without current 5-minute averages the engine ranks nothing. The page says so, and does not make it
// read as a list without flips.
describe('the state of the 5-minute averages', () => {
  const statOf = (markup, label) => markup.match(new RegExp(`<div class="stat-label">${label}</div>.*?<div class="stat-sub">.*?</div>`, 's'))?.[0] ?? '';
  const STATES = [
    ['loading', { fetchedAt: null }, 'The 5-minute averages are still loading', 'Loading…'],
    ['unavailable', { fetchedAt: null, failed: true }, 'The 5-minute averages are unavailable', 'Unavailable'],
    ['out of date', { fetchedAt: NOW - 12 * MINUTE, stale: true }, 'The 5-minute averages are out of date', '12 min ago'],
    ['out of date after a failure', { fetchedAt: NOW - 12 * MINUTE, stale: true, failed: true }, 'The 5-minute averages are out of date', '12 min ago'],
  ];
  const TITLES = [...new Set(STATES.map(([, , title]) => title))];

  it('shows their age beside the others, and no warning, while they are current', () => {
    const markup = draw(tradingAnswer(ITEMS, { averages: { fetchedAt: NOW - 2 * MINUTE } }));
    expect(statOf(markup, '5-minute averages')).toContain('>2 min ago<');
    expect(statOf(markup, '5-minute averages')).not.toContain('chip-old');
    expect(statOf(markup, 'Latest prices')).toContain('>3 min ago<');
    expect(markup).not.toMatch(/paused/i);
    for (const title of TITLES) expect(markup).not.toContain(title);
  });

  it.each(STATES)('%s: warns, pauses the flips and headlines none', (_label, averages, title, value) => {
    // Rows that came along would still not be shown.
    for (const rows of [[], tradingAnswer(ITEMS).rows]) {
      const markup = draw({ ...tradingAnswer(ITEMS, { averages }), rows });
      expect(markup).toMatch(new RegExp(`<div class="note-box" role="status"><strong>${title}\\.</strong>`));
      expect(TITLES.filter((each) => markup.includes(each))).toEqual([title]);
      expect(statOf(markup, '5-minute averages')).toContain(value);
      expect(statOf(markup, 'Flips found')).toContain('>Paused<');
      expect(markup).toContain('Flips are paused');
      expect(shownIds(markup)).toEqual([]);
      expect(markup).not.toMatch(/Top pick|Best available|No flips pass|No data yet|No item matches|No watched items/);
    }
  });

  it('marks them alone as old, whatever the state of the others', () => {
    const old = (markup) => ['Latest prices', '5-minute averages', 'Hourly volumes'].map((label) => statOf(markup, label).includes('chip-old'));
    const averages = { fetchedAt: NOW - 12 * MINUTE, stale: true };
    expect(old(draw(tradingAnswer(ITEMS, { averages })))).toEqual([false, true, false]);
    expect(old(draw(tradingAnswer(ITEMS, { averages, volumesStale: true })))).toEqual([false, true, true]);
    expect(old(draw(tradingAnswer(ITEMS, { stale: true })))).toEqual([true, false, false]);
  });

  it('speaks of no figure in the table while there is none', () => {
    for (const volumes of [{ volumesAt: null }, { volumesStale: true }]) {
      const markup = draw(tradingAnswer(ITEMS, { averages: { fetchedAt: null }, ...volumes }));
      expect(markup).not.toMatch(/Trade volumes are still loading|Hourly volumes may be out of date/);
    }
  });

  it('keeps the filters in reach, and says paused whatever is searched for or watched', () => {
    const answer = tradingAnswer(ITEMS, { averages: { fetchedAt: null } });
    for (const state of [{ tradingSearch: 'whip' }, { watchedOnly: true }]) {
      const markup = draw(answer, state);
      expect(markup).toContain('data-input="trading-risk"');
      expect(markup).toContain('Flips are paused');
      expect(markup).not.toMatch(/No item matches|No watched items/);
    }
    const ctx = fakeContext(vi, { data: answer, state: { now: NOW } });
    geTrading.inputs['trading-search'](ctx, 'whip');
    expect(toString(ctx.patch.mock.calls[0][1])).toContain('Flips are paused');
  });

  it('keeps the filter for watched items in reach through a pause, where any is watched', () => {
    const paused = (watched) => draw(tradingAnswer(ITEMS, { averages: { stale: true }, watched }));
    expect(paused([4151])).toContain('id="trading-watched"');
    expect(paused([])).not.toContain('id="trading-watched"');
  });

  it('says until when a list holds good, and nothing of the kind while there is none', () => {
    const answer = tradingAnswer(ITEMS);
    expect(geTrading.expiresAt(answer)).toBe(answer.averages.expiresAt);
    for (const other of [null, { ironman: true }, { locked: true }, tradingAnswer(ITEMS, { averages: { stale: true } }), tradingAnswer(ITEMS, { averages: { fetchedAt: null } })]) expect(geTrading.expiresAt(other)).toBeNull();
  });

  it('takes an answer that says nothing of them for one without them', () => {
    const data = tradingAnswer(ITEMS);
    delete data.averages;
    const markup = draw(data);
    expect(markup).toContain(TITLES[0]);
    expect(shownIds(markup)).toEqual([]);
  });

  it('keeps the open chart through a pause, and drops it where its row is no longer listed', async () => {
    const api = (answer) => ({ accounts: { state: async () => ({ activeId: 'a' }) }, geTrading: { get: async () => answer }, data: { status: async () => [] } });
    const state = { accountId: 'a', chart: { id: 4151, lookback: '24h' } };
    await geTrading.load(api(tradingAnswer(ITEMS, { averages: { stale: true } })), state);
    expect(state.chart).toEqual({ id: 4151, lookback: '24h' });
    await geTrading.load(api(tradingAnswer(ITEMS)), state);
    expect(state.chart).toBeDefined();
    await geTrading.load(api(tradingAnswer(ITEMS.filter(({ id }) => id !== 4151))), state);
    expect(state.chart).toBeUndefined();
  });
});

describe('what the figures are said to be', () => {
  const markup = draw(tradingAnswer(ITEMS));
  const titleOf = (heading) => markup.match(new RegExp(`<th[^>]*title="([^"]*)">${heading}`))?.[1] ?? '';

  it('calls traded per hour a rough liquidity guide and confidence an estimate', () => {
    expect(titleOf('Traded per hour')).toContain('rough guide from past trades');
    for (const caveat of ['not order-book depth', 'not a live quote', 'not a guarantee an order fills']) expect(titleOf('Traded per hour')).toContain(caveat);
    expect(titleOf('Confidence')).toContain('liquidity, freshness and margin');
    expect(titleOf('Confidence')).toContain('not a promise of profit');
  });

  it('says once that the figures are estimates', () => {
    expect(markup.match(/Estimates from past Wiki trade data\. Actual fills and prices can differ\./g)).toHaveLength(1);
  });

  it('promises nothing', () => {
    for (const options of [{}, { stale: true }, { volumesStale: true }, { volumesAt: null }]) {
      expect(draw(tradingAnswer(ITEMS, options))).not.toMatch(/guaranteed|risk-free|sure profit/i);
    }
  });
});

describe('the handlers', () => {
  const data = tradingAnswer(ITEMS);

  it('the risk selector shows the level in force', () => {
    for (const riskTolerance of ['low', 'medium', 'high']) {
      const markup = draw({ ...data, prefs: { ...data.prefs, riskTolerance } });
      const select = markup.slice(markup.indexOf('data-input="trading-risk"'), markup.indexOf('</select>', markup.indexOf('data-input="trading-risk"')));
      expect([...select.matchAll(/<option value="(\w+)"( selected)?>/g)].map((match) => [match[1], match[2] !== undefined])).toEqual(['low', 'medium', 'high'].map((level) => [level, level === riskTolerance]));
    }
    expect(draw(data)).not.toContain('value="balanced"');
  });

  it('typing a search replaces the list alone', () => {
    const ctx = fakeContext(vi, { data });
    geTrading.inputs['trading-search'](ctx, 'whip');
    expect(ctx.state.tradingSearch).toBe('whip');
    const [selector, markup, fromStart] = ctx.patch.mock.calls[0];
    expect([selector, fromStart]).toEqual(['#opps-list', true]);
    expect(shownIds(toString(markup))).toEqual([4151]);
    expect(ctx.reload).not.toHaveBeenCalled();
  });

  it('the sort and the watched box keep their choice and show the view again', async () => {
    const ctx = fakeContext(vi, { data });
    await geTrading.inputs['trading-sort'](ctx, 'roi');
    await geTrading.inputs['trading-watched'](ctx, true);
    await geTrading.inputs['trading-sort'](ctx, 'nonsense');
    expect(ctx.state).toMatchObject({ tradingSort: 'roi', watchedOnly: true });
    expect(ctx.reload).toHaveBeenCalledTimes(2);
  });

  it('a risk level is stored as a whole bundle and the list asked for again', async () => {
    const set = vi.fn(async () => {});
    const stored = { budget: 5000000, minProfit: 100, minRoi: 0.02, minVolume: 50, maxPerItem: 70, style: 'high-volume', riskTolerance: 'medium' };
    const ctx = fakeContext(vi, { data, api: { settings: { get: vi.fn(async () => ({ tradingPrefs: stored })), set } } });
    await geTrading.inputs['trading-risk'](ctx, 'low');
    expect(set.mock.calls).toEqual([[{ tradingPrefs: { ...stored, riskTolerance: 'low' } }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    await geTrading.inputs['trading-risk'](ctx, 'reckless');
    expect(set).toHaveBeenCalledTimes(1);
  });
});

describe('the budget and the filters', () => {
  const data = tradingAnswer(ITEMS);
  const FIELDS = ['trading-budget', 'trading-min-profit', 'trading-min-roi', 'trading-min-volume', 'trading-max-per-item'];
  const stored = { budget: 5000000, minProfit: 100, minRoi: 0.02, minVolume: 50, maxPerItem: 70, style: 'high-volume', riskTolerance: 'low' };
  const setUp = () => {
    const set = vi.fn(async () => {});
    const ctx = fakeContext(vi, { data, api: { settings: { get: vi.fn(async () => ({ tradingPrefs: stored })), set } } });
    return { ctx, set };
  };
  const inputOf = (markup, name) => markup.match(new RegExp(`<input[^>]*data-input="${name}"[^>]*>`))?.[0] ?? '';

  it('shows the five stored values, ROI as a percentage', () => {
    const markup = draw(tradingAnswer(ITEMS, { prefs: { ...TRADING_DEFAULTS, budget: 1000000, minProfit: 3, minRoi: 0.07, minVolume: 25, maxPerItem: 9 } }));
    const shown = FIELDS.map((name) => inputOf(markup, name).match(/ value="([^"]*)"/)?.[1]);
    expect(shown).toEqual(['1000000', '3', '7', '25', '9']);
    // Text fields: a number field loses the caret when it is written anew, and the typing with it.
    for (const name of FIELDS) expect(inputOf(markup, name)).toMatch(/type="text" inputmode="(numeric|decimal)"/);
    expect(markup).toContain('Budget (gp)');
    expect(markup).toContain('Min net profit per item (gp)');
    expect(markup).toContain('Min ROI (%)');
    expect(markup).toContain('Min hourly volume');
    expect(markup).toContain('Max units per item (0 = no limit)');
    expect(markup).toContain('data-action="trading-reset-filters"');
    expect(markup).toContain('Reset filters');
  });

  const draftKey = { 'trading-budget': 'budget', 'trading-min-profit': 'minProfit', 'trading-min-roi': 'minRoi', 'trading-min-volume': 'minVolume', 'trading-max-per-item': 'maxPerItem' };
  const apply = (ctx) => geTrading.actions['trading-apply-filters'](ctx, {});

  it('a keystroke keeps the typed text and writes and reloads nothing', () => {
    const { ctx, set } = setUp();
    for (const name of FIELDS) for (const value of ['1', '10', '1,0']) geTrading.inputs[name](ctx, value);
    expect(ctx.state.filterDraft).toEqual(Object.fromEntries(FIELDS.map((name) => [draftKey[name], '1,0'])));
    expect(ctx.api.settings.get).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(ctx.reload).not.toHaveBeenCalled();
    expect(ctx.patch).not.toHaveBeenCalled();
  });

  it('shows what is typed over the stored value, also an emptied field', () => {
    const markup = draw(data, { filterDraft: { budget: '1,000,000', minRoi: '2.', minProfit: '' } });
    const shown = FIELDS.map((name) => inputOf(markup, name).match(/ value="([^"]*)"/)?.[1]);
    expect(shown).toEqual(['1,000,000', '', '2.', '0', '0']);
  });

  it('offers Apply, by button and by Enter in every field', () => {
    const markup = draw(data);
    for (const name of FIELDS) expect(inputOf(markup, name)).toContain('data-enter="trading-apply-filters"');
    expect(markup).toMatch(/<button[^>]*data-action="trading-apply-filters"[^>]*>Apply<\/button>/);
  });

  it('apply writes the whole bundle once, with the full numbers, and reloads once', async () => {
    const { ctx, set } = setUp();
    for (const value of ['1', '10', '1000000']) geTrading.inputs['trading-budget'](ctx, value);
    geTrading.inputs['trading-min-roi'](ctx, '5');
    await apply(ctx);
    expect(set.mock.calls).toEqual([[{ tradingPrefs: { ...stored, budget: 1000000, minRoi: 0.05 } }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.state.filterDraft).toBeUndefined();
  });

  it.each([
    ['budget', '99999999999', 2147483647],
    ['minProfit', '1e300', 2147483647],
    ['minProfit', '250', 250],
    ['minRoi', '2.5', 0.025],
    ['minRoi', '5000', 10],
    ['minVolume', '12.9', 12],
    ['minVolume', '99999999999', 2147483647],
    ['maxPerItem', '0', 0],
    ['maxPerItem', '99999999999', 2147483647],
  ])('apply takes %s typed as %s as %s', async (field, typed, taken) => {
    const { ctx, set } = setUp();
    ctx.state.filterDraft = { [field]: typed };
    await apply(ctx);
    expect(set.mock.calls).toEqual([[{ tradingPrefs: { ...stored, [field]: taken } }]]);
  });

  it.each(['', '   ', '-10', 'abc', 'Infinity', '1,000,000', '10m'])('apply keeps the stored value of a field that holds "%s"', async (typed) => {
    const { ctx, set } = setUp();
    ctx.state.filterDraft = Object.fromEntries(Object.values(draftKey).map((field) => [field, typed]));
    await apply(ctx);
    expect(set.mock.calls).toEqual([[{ tradingPrefs: stored }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.state.filterDraft).toBeUndefined();
  });

  it('keeps what is typed where it could not be saved', async () => {
    const { ctx, set } = setUp();
    set.mockRejectedValueOnce(new Error('disk'));
    ctx.state.filterDraft = { budget: '1000000' };
    await expect(apply(ctx)).rejects.toThrow('disk');
    expect(ctx.state.filterDraft).toEqual({ budget: '1000000' });
  });

  it('a change of the risk level leaves what is typed in the fields', async () => {
    const { ctx } = setUp();
    ctx.state.filterDraft = { budget: '1000000' };
    await geTrading.inputs['trading-risk'](ctx, 'high');
    expect(ctx.state.filterDraft).toEqual({ budget: '1000000' });
  });

  it('reset restores the five defaults, drops what is typed and keeps the style and the risk level', async () => {
    const { ctx, set } = setUp();
    ctx.state.filterDraft = { budget: '77' };
    await geTrading.actions['trading-reset-filters'](ctx);
    expect(set.mock.calls).toEqual([[{ tradingPrefs: { ...TRADING_DEFAULTS, style: 'high-volume', riskTolerance: 'low' } }]]);
    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(ctx.state.filterDraft).toBeUndefined();
  });
});

describe('load', () => {
  const apiOf = (ids, answers) => ({
    accounts: { state: vi.fn(async () => ({ activeId: ids.length > 1 ? ids.shift() : ids[0] })) },
    geTrading: { get: vi.fn(async () => (answers.length > 1 ? answers.shift() : answers[0])) },
  });

  it('answers what the main process sends', async () => {
    const answer = tradingAnswer(ITEMS);
    expect(await geTrading.load(apiOf(['a'], [answer]), {})).toBe(answer);
  });

  it('marks an empty list whose item data has not arrived', async () => {
    const statusOf = (fetchedAt) => ({ status: vi.fn(async () => [{ name: 'mapping', fetchedAt }]) });
    const empty = tradingAnswer([]);
    expect(await geTrading.load({ ...apiOf(['a'], [empty]), data: statusOf(null) }, {})).toEqual({ ...empty, mappingMissing: true });
    expect(await geTrading.load({ ...apiOf(['a'], [empty]), data: statusOf(NOW) }, {})).toBe(empty);
  });

  it('asks again where the account changed while it asked', async () => {
    const api = apiOf(['a', 'b', 'b'], [{ locked: true }, { ironman: true }]);
    expect(await geTrading.load(api, {})).toEqual({ ironman: true });
    expect(api.geTrading.get).toHaveBeenCalledTimes(2);
  });

  it('drops the watched filter and the search of another account, and keeps the sort', async () => {
    const state = { accountId: 'a', watchedOnly: true, tradingSearch: 'whip', tradingSort: 'roi' };
    await geTrading.load(apiOf(['b'], [null]), state);
    expect(state).toEqual({ accountId: 'b', tradingSort: 'roi' });
  });
});

describe('the smoke steps', () => {
  it('searches for the first pick and clears the search again', async () => {
    const data = tradingAnswer(ITEMS);
    const ctx = fakeContext(vi, { data });
    await geTrading.smoke(() => ctx);
    expect(ctx.patch).toHaveBeenCalledTimes(2);
    expect(ctx.state.tradingSearch).toBe('');
  });

  // The prices of a seeded run are there and current, so a list without rows is a fault.
  it('reports a list without rows where there are prices', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const answer of [tradingAnswer(ITEMS, { averages: { stale: true } }), tradingAnswer([])]) await geTrading.smoke(() => fakeContext(vi, { data: answer }));
    expect(said).toHaveBeenCalledTimes(2);
    said.mockClear();
    await geTrading.smoke(() => fakeContext(vi, { data: tradingAnswer([], { fetchedAt: null }) }));
    expect(said).not.toHaveBeenCalled();
    said.mockRestore();
  });

  it('does nothing without rows', async () => {
    const ctx = fakeContext(vi, { data: { locked: true } });
    await geTrading.smoke(() => ctx);
    expect(ctx.patch).not.toHaveBeenCalled();
  });
});

describe('the entry of the navigation', () => {
  const idsIn = (mode) => [...toString(navList(navViews(VIEWS, mode), 'dashboard')).matchAll(/data-view="([^"]*)"/g)].map((match) => match[1]);

  it('stands after Playstyle for an account that can trade', () => {
    for (const mode of ['regular', null, undefined]) {
      const ids = idsIn(mode);
      expect(ids[ids.indexOf('playstyle') + 1]).toBe('ge-trading');
    }
  });

  it('is left out for every kind of ironman', () => {
    for (const mode of ['ironman', 'hardcore', 'ultimate', 'group']) {
      expect(idsIn(mode)).not.toContain('ge-trading');
      expect(idsIn(mode)).toContain('playstyle');
    }
  });
});

describe('the watch star', () => {
  const apiWith = () => ({ geTrading: { watch: vi.fn(async () => []), unwatch: vi.fn(async () => []) } });

  it('stands in every row and tells whether the item is watched', () => {
    const markup = draw(tradingAnswer(ITEMS, { watched: [4151] }));
    expect(markup.match(/data-action="trading-star"/g)).toHaveLength(ITEMS.length);
    expect(rowOf(markup, 4151)).toContain('aria-pressed="true"');
    expect(rowOf(markup, 561)).toContain('aria-pressed="false"');
    expect(rowOf(markup, 561)).not.toContain('getrade-watch"');
  });

  it('adds and takes away, flips the row and writes the list anew', async () => {
    const data = tradingAnswer(ITEMS);
    const api = apiWith();
    const ctx = fakeContext(vi, { api, data });

    await geTrading.actions['trading-star'](ctx, { item: '4151' });
    expect(api.geTrading.watch.mock.calls).toEqual([[{ itemId: 4151 }]]);
    expect(data.rows.find((row) => row.id === 4151).watched).toBe(true);
    expect(data.counts.watched).toBe(1);
    const patched = Object.fromEntries(ctx.patch.mock.calls.map(([selector, markup]) => [selector, toString(markup)]));
    expect(rowOf(patched['#opps-list'], 4151)).toContain('aria-pressed="true"');
    expect(patched['#trading-controls']).toContain('data-input="trading-watched"');

    await geTrading.actions['trading-star'](ctx, { item: '4151' });
    expect(api.geTrading.unwatch.mock.calls).toEqual([[{ itemId: 4151 }]]);
    expect(data.rows.find((row) => row.id === 4151).watched).toBe(false);
    expect(data.counts.watched).toBe(0);
  });

  // The licence can lapse while the list is on screen: the view is asked for again and says so.
  it.each([[null], [{ locked: true }], [{ ironman: true }]])('loads the view again and flips nothing when the answer is %o', async (answer) => {
    const data = tradingAnswer(ITEMS);
    const ctx = fakeContext(vi, { api: { geTrading: { watch: vi.fn(async () => answer) } }, data });

    await geTrading.actions['trading-star'](ctx, { item: '4151' });

    expect(ctx.reload).toHaveBeenCalledTimes(1);
    expect(data.rows.find((row) => row.id === 4151).watched).not.toBe(true);
    expect(ctx.patch).not.toHaveBeenCalled();
  });

  it('does nothing for an item that is not listed', async () => {
    const api = apiWith();
    const ctx = fakeContext(vi, { api, data: tradingAnswer(ITEMS) });
    await geTrading.actions['trading-star'](ctx, { item: '999' });
    expect(api.geTrading.watch).not.toHaveBeenCalled();
    expect(ctx.patch).not.toHaveBeenCalled();
  });
});

describe('the price chart of a row', () => {
  const points = [
    { timestamp: NOW / 1000 - 600, avgHighPrice: 1600000, avgLowPrice: 1500000, highPriceVolume: 1, lowPriceVolume: 1 },
    { timestamp: NOW / 1000 - 300, avgHighPrice: 1610000, avgLowPrice: 1510000, highPriceVolume: 1, lowPriceVolume: 1 },
  ];
  const setUp = (answer) => {
    const series = vi.fn(async () => answer);
    const ctx = fakeContext(vi, { api: { geTrading: { series } }, data: tradingAnswer(ITEMS) });
    return { ctx, series };
  };
  const lastPatch = (ctx) => toString(ctx.patch.mock.calls.at(-1)[1]);
  const open = (ctx) => geTrading.actions['trading-chart'](ctx, { item: '4151' });

  it('offers a chart for every row and asks for nothing until one is opened', () => {
    const markup = draw(tradingAnswer(ITEMS));
    expect(markup.match(/data-action="trading-chart"/g)).toHaveLength(ITEMS.length);
    expect(markup).not.toContain('<svg');
  });

  it('asks once and draws the points', async () => {
    const { ctx, series } = setUp({ id: 4151, lookback: '24h', timestep: 300, points });
    await open(ctx);
    expect(series.mock.calls).toEqual([[{ id: 4151, lookback: '24h' }]]);
    expect(toString(ctx.patch.mock.calls[0][1])).toContain('Loading');
    expect(ctx.patch.mock.calls.at(-1)[0]).toBe('#trading-chart');
    expect(lastPatch(ctx)).toContain('<svg');
    expect(lastPatch(ctx)).toContain('2 points');
    // It stays in the view as it is drawn anew.
    expect(rowOf(draw(ctx.data, ctx.state), 4151)).toContain('<svg');
  });

  it('drops the series when the row is closed', async () => {
    const { ctx } = setUp({ points });
    await open(ctx);
    await open(ctx);
    expect(ctx.state.chart).toBeUndefined();
    expect(lastPatch(ctx)).not.toContain('<svg');
  });

  it('asks again for another period', async () => {
    const { ctx, series } = setUp({ points });
    await open(ctx);
    await geTrading.actions['trading-range'](ctx, { lookback: '7d' });
    await geTrading.actions['trading-range'](ctx, { lookback: '2y' });
    expect(series.mock.calls.at(-1)).toEqual([{ id: 4151, lookback: '7d' }]);
    expect(series).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an error', { id: 4151, lookback: '24h', error: 'unavailable' }],
    ['no answer', null],
    ['a refusal', { locked: true }],
  ])('says it could not load on %s', async (_what, answer) => {
    const { ctx } = setUp(answer);
    await open(ctx);
    expect(lastPatch(ctx)).toContain('load the chart');
    expect(lastPatch(ctx)).not.toContain('<svg');
  });

  it('says it could not load where the call throws', async () => {
    const { ctx, series } = setUp(null);
    series.mockRejectedValueOnce(new Error('boom'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await open(ctx);
    expect(lastPatch(ctx)).toContain('load the chart');
    logged.mockRestore();
  });

  it('says there were no trades for an empty series', async () => {
    const { ctx } = setUp({ points: [] });
    await open(ctx);
    expect(lastPatch(ctx)).toContain('No recent trades');
    expect(lastPatch(ctx)).not.toContain('<svg');
  });

  it('leaves alone a chart that was closed while it was asked for', async () => {
    let answer;
    const series = vi.fn(() => new Promise((resolve) => { answer = resolve; }));
    const ctx = fakeContext(vi, { api: { geTrading: { series } }, data: tradingAnswer(ITEMS) });
    const first = open(ctx);
    await open(ctx);
    const patches = ctx.patch.mock.calls.length;
    answer({ points });
    await first;
    expect(ctx.patch).toHaveBeenCalledTimes(patches);
    expect(ctx.state.chart).toBeUndefined();
  });

  it('drops the chart of another account', async () => {
    const state = { accountId: 'a', chart: { id: 4151, lookback: '24h' } };
    await geTrading.load({ accounts: { state: async () => ({ activeId: 'b' }) }, geTrading: { get: async () => null } }, state);
    expect(state.chart).toBeUndefined();
  });
});
