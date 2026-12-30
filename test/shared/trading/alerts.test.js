import { describe, expect, it } from 'vitest';
import { ALERT_DEFAULTS, ALERT_MINUTES, WORTH_TELLING, alertOf, alertText, asTold, dropsToTell, isAlertSettings, keepAlertSettings, leastToTell, readAlertSettings, sinkingToTell, stillTold, tradesToTell } from '../../../src/shared/trading/alerts.js';

const HOUR = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const trade = (id, over = {}) => ({
  id,
  name: `Item ${id}`,
  buy: 1000,
  sell: 1100,
  icon: `Item ${id}.png`,
  quantity: 50,
  netPerUnit: 78,
  roi: 0.078,
  capital: 50_000,
  expectedProfit: 100_000,
  potentialProfit: 150_000,
  volumePerHour: { low: 900, high: 700 },
  profitConfidence: { level: 'high', factors: [] },
  fillConfidence: { level: 'medium', factors: [] },
  confidence: 'medium',
  freshness: { highAgeMs: 4 * 60_000, lowAgeMs: 90_000 },
  riskLevel: { level: 'medium', why: 'It is thin.' },
  why: ['It leaves something on each.', 'Many are traded.'],
  ...over,
});
const drop = (id, kind, over = {}) => ({
  id, kind, name: `Item ${id}`, icon: null, fall: 0.154, before: 1_000_000, price: 846_000, volumePerHour: { low: 40, high: 60 },
  riskLevel: { level: 'high', why: 'It can fall again.' }, why: ['It fell.'],
  ...(kind === 'steady'
    ? { buy: 850_000, sell: 923_000, netPerUnit: 54_540, quantity: 70, capital: 59_500_000, roi: 0.0642, potentialProfit: 3_817_800, expectedProfit: 763_560 }
    : { buy: null, sell: null, netPerUnit: null, quantity: null, capital: null, roi: null, potentialProfit: null, expectedProfit: null }),
  ...over,
});
const sinking = (id, over = {}) => ({ id, kind: 'sinking', name: `Item ${id}`, icon: null, before: 1100, price: 990, fall: 0.1, since: NOW - 2 * HOUR, ...over });
const settings = (over) => ({ ...ALERT_DEFAULTS, enabled: true, ...over });
const ids = (trades, over, told = {}, now = NOW) => tradesToTell(trades, settings(over), told, now).map(({ id }) => id);

describe('alert settings', () => {
  it('are on until the player turns them off, falls too', () => {
    expect(ALERT_DEFAULTS).toEqual({ enabled: true, drops: true, minutes: 15, minProfit: 0, minRoi: 0, minConfidence: 'medium', minVolume: 0 });
    expect(ALERT_MINUTES).toEqual([15, 30, 60]);
    expect(readAlertSettings({})).toEqual(ALERT_DEFAULTS);
    expect(readAlertSettings(undefined)).toEqual(ALERT_DEFAULTS);
  });

  it.each([
    ['nothing', null], ['a list', []], ['a part of it', { enabled: true }],
    ['another frequency', settings({ minutes: 1 })], ['a frequency as text', settings({ minutes: '30' })],
    ['a negative amount', settings({ minProfit: -1 })], ['no number', settings({ minRoi: Number.NaN })],
    ['low confidence, which is never recommended', settings({ minConfidence: 'low' })], ['a word for on', settings({ enabled: 'yes' })],
  ])('refuses %s', (_label, value) => {
    expect(isAlertSettings(value)).toBe(false);
  });

  // Whoever turned them off, or on, before there were alerts of falls must find them so.
  it('takes a bundle of before the falls, and fills those in', () => {
    const { drops, ...older } = settings({ enabled: false, minutes: 60 });
    expect(isAlertSettings(older)).toBe(true);
    expect(keepAlertSettings(older)).toEqual({ ...older, drops: true });
    expect(isAlertSettings({ ...older, drops: 'yes' })).toBe(false);
    expect(drops).toBe(true);
  });

  it('takes a complete bundle', () => {
    expect(isAlertSettings(settings({ minutes: 60, minProfit: 50_000, minRoi: 0.02, minConfidence: 'high', minVolume: 10 }))).toBe(true);
  });

  it('reads a field that is not valid as its default', () => {
    expect(readAlertSettings({ tradingAlerts: { ...settings(), minutes: 7, minProfit: 5 } })).toEqual(settings({ minProfit: 5 }));
  });
});

describe('which trades an alert is sent for', () => {
  it('those that clear every limit of the player', () => {
    expect(ids([trade(1), trade(2)])).toEqual([1, 2]);
    expect(ids([trade(1), trade(2, { expectedProfit: 90_000 })], { minProfit: 95_000 })).toEqual([1]);
    expect(ids([trade(1), trade(2, { roi: 0.01 })], { minRoi: 0.05 })).toEqual([1]);
    expect(ids([trade(1), trade(2, { volumePerHour: { low: 10, high: 5000 } })], { minVolume: 100 })).toEqual([1]);
    expect(ids([trade(1), trade(2, { confidence: 'high' })], { minConfidence: 'high' })).toEqual([2]);
  });

  it('none while alerts are off', () => {
    expect(ids([trade(1)], { enabled: false })).toEqual([]);
  });

  it('not the same trade again for as long as it is there, however good it gets', () => {
    const told = stillTold(asTold({}, trade(1), NOW), [trade(1)]);
    expect(ids([trade(1)], {}, told, NOW + 40 * HOUR)).toEqual([]);
    expect(ids([trade(1, { expectedProfit: 900_000 })], {}, told, NOW + HOUR)).toEqual([]);
  });

  it('again once it was gone in between, and four hours went by', () => {
    const told = stillTold(asTold({}, trade(1), NOW), [trade(2)]);
    expect(ids([trade(1)], {}, told, NOW + 4 * HOUR - 1)).toEqual([]);
    expect(ids([trade(1)], {}, told, NOW + 4 * HOUR)).toEqual([1]);
    // It stays gone when it comes back, until it is told of again.
    expect(ids([trade(1)], {}, stillTold(told, [trade(1)]), NOW + 4 * HOUR)).toEqual([1]);
  });

  it('again where it was gone and the clock was set back past what was told', () => {
    expect(ids([trade(1)], {}, { 1: { kind: 'flip', at: NOW + HOUR, gone: true } }, NOW)).toEqual([1]);
  });
});

// The million a trade should bring is a goal. Were it the limit of the alerts too, a player would hear of nothing on most days.
describe('the least profit an alert is sent for', () => {
  it('is what the player set for the alerts, whatever that is', () => {
    expect(leastToTell(settings({ minProfit: 30_000 }), 1_000_000)).toBe(30_000);
    expect(leastToTell(settings({ minProfit: 2_000_000 }), 1_000_000)).toBe(2_000_000);
  });

  it('is a hundred thousand where they set none, or the profit wanted of a trade where that is less', () => {
    expect(WORTH_TELLING).toBe(100_000);
    expect(leastToTell(settings(), 1_000_000)).toBe(100_000);
    expect(leastToTell(settings(), 20_000)).toBe(20_000);
    expect(leastToTell(settings(), 0)).toBe(0);
  });
});

describe('which recommended items an alert is sent for when they fall', () => {
  const tell = (found, over, told = {}, now = NOW) => sinkingToTell(found, settings(over), told, now).map(({ id }) => id);

  it('each one once, also where falls in general are not wanted, and none while alerts are off', () => {
    expect(tell([sinking(1), sinking(2)])).toEqual([1, 2]);
    expect(tell([sinking(1)], { drops: false })).toEqual([1]);
    expect(tell([sinking(1)], { enabled: false })).toEqual([]);
    const told = asTold({}, sinking(1), NOW);
    expect(tell([sinking(1, { fall: 0.3 })], {}, stillTold(told, [sinking(1)]), NOW + 40 * HOUR)).toEqual([]);
    expect(tell([sinking(1)], {}, stillTold(told, []), NOW + 4 * HOUR - 1)).toEqual([]);
    expect(tell([sinking(1)], {}, stillTold(told, []), NOW + 4 * HOUR)).toEqual([1]);
  });
});

describe('which falls an alert is sent for', () => {
  const told = (kind, over = {}) => ({ 1: { kind, at: NOW, gone: false, ...over } });
  const tell = (drops, over, before = {}, now = NOW) => dropsToTell(drops, settings(over), before, now).map(({ id, kind }) => `${id} ${kind}`);

  it('those that are new, unless falls or all alerts are off', () => {
    expect(tell([drop(1, 'falling'), drop(2, 'steady')])).toEqual(['1 falling', '2 steady']);
    expect(tell([drop(1, 'falling')], { drops: false })).toEqual([]);
    expect(tell([drop(1, 'falling')], { enabled: false })).toEqual([]);
  });

  it('holds a possible buy to the limits of the player, and every fall to the volume', () => {
    expect(tell([drop(1, 'falling'), drop(2, 'steady')], { minProfit: 800_000 })).toEqual(['1 falling']);
    expect(tell([drop(1, 'falling'), drop(2, 'steady')], { minRoi: 0.1 })).toEqual(['1 falling']);
    expect(tell([drop(1, 'falling'), drop(2, 'steady')], { minVolume: 50 })).toEqual([]);
  });

  it('tells of the same fall once, and of the same item again a day after it was over', () => {
    expect(tell([drop(1, 'falling')], {}, told('falling'), NOW + 90 * HOUR)).toEqual([]);
    expect(tell([drop(1, 'falling')], {}, told('falling', { gone: true }), NOW + 24 * HOUR - 1)).toEqual([]);
    expect(tell([drop(1, 'falling')], {}, told('falling', { gone: true }), NOW + 24 * HOUR)).toEqual(['1 falling']);
  });

  it('tells when it steadies, not sooner than four hours on, and at once when it falls again after that', () => {
    expect(tell([drop(1, 'steady')], {}, told('falling'), NOW + 4 * HOUR - 1)).toEqual([]);
    expect(tell([drop(1, 'steady')], {}, told('falling'), NOW + 4 * HOUR)).toEqual(['1 steady']);
    expect(tell([drop(1, 'falling')], {}, told('steady'), NOW + 1)).toEqual(['1 falling']);
  });

  it('knows a fall that turned steady as gone, as that fall', () => {
    expect(stillTold(told('falling'), [drop(1, 'steady')])[1].gone).toBe(true);
    expect(stillTold(told('falling'), [drop(1, 'falling')])[1].gone).toBe(false);
  });
});

describe('the words of an alert', () => {
  it('name the item, both prices, how many, the profit on each and in all, the return, the volume and the risk', () => {
    const { title, body } = alertText(trade(1));
    expect(title).toBe('Item 1: about 100K gp expected');
    expect(body.split('\n')).toEqual([
      'Buy 50 at 1,000 or less, sell at 1,100: 78 on each after tax.',
      'If all of it sells: 150K gp. ROI 7.8%.',
      'About 700 trades an hour. Medium risk: It is thin.',
    ]);
  });

  it('never word a price that falls as something to buy', () => {
    const { title, body } = alertText(drop(1, 'falling'));
    expect(title).toBe('Item 1 fell 15% and is still falling');
    expect(body.split('\n')).toEqual(['From about 1,000,000 to 846,000 gp within two days.', 'Not a reason to buy. GearScape tells you if it steadies.', 'About 40 trades an hour. High risk.']);
    expect(`${title} ${body.replace('Not a reason to buy', '')}`).not.toMatch(/buy|sell|profit|expected|ROI/i);
  });

  it('warn of a recommended item that falls, without a word on what it can bring', () => {
    const { title, body } = alertText(sinking(1));
    expect(title).toBe('Item 1 is down 10% since it was recommended');
    expect(body.split('\n')).toEqual(['From about 1,100 to 990 gp.', 'The plan you were shown no longer holds. Look at the item before you buy more of it, or sell what you have.']);
    expect(alertText(sinking(1, { before: 5.5, price: 4.5, fall: 0.18 })).body).toContain('From about 5.5 to 4.5 gp.');
    expect(alertOf(sinking(1), NOW)).toEqual({
      key: `sinking-1-${NOW}`, kind: 'sinking', itemId: 1, name: 'Item 1', icon: null, at: NOW, title, reason: 'From about 1,100 to 990 gp. The plan you were shown no longer holds. Look at the item before you buy more of it, or sell what you have.',
      buy: null, sell: null, netPerUnit: null, quantity: null, capital: null, expectedProfit: null, potentialProfit: null, roi: null, volumePerHour: null, riskLevel: null,
    });
  });

  it('call a price that has steadied a possible buy, with what it can bring and what to count on', () => {
    const { title, body } = alertText(drop(1, 'steady'));
    expect(title).toBe('Item 1 has steadied after falling 15%');
    expect(body.split('\n')).toEqual([
      'A possible buy. Buy 70 at 850,000 or less, sell at 923,000: 54,540 on each after tax.',
      'If it climbs halfway back: 3.82M gp. Count on about 764K gp. ROI 6.4%.',
      'About 40 trades an hour. High risk: it can fall again.',
    ]);
  });

  it('come with every figure and the picture for the page', () => {
    expect(alertOf(trade(1), NOW)).toEqual({
      key: `flip-1-${NOW}`, kind: 'flip', itemId: 1, name: 'Item 1', icon: 'Item 1.png', at: NOW, title: 'Item 1: about 100K gp expected',
      buy: 1000, sell: 1100, netPerUnit: 78, quantity: 50, capital: 50_000, expectedProfit: 100_000, potentialProfit: 150_000, roi: 0.078,
      volumePerHour: { low: 900, high: 700 }, riskLevel: { level: 'medium', why: 'It is thin.' }, reason: 'It leaves something on each. Many are traded.',
    });
    expect(alertOf(drop(1, 'falling'), NOW)).toMatchObject({ kind: 'falling', buy: null, sell: null, expectedProfit: null, quantity: null });
  });

  it('never call a trade safe or certain', () => {
    for (const subject of [trade(1), drop(1, 'falling'), drop(1, 'steady'), sinking(1)]) {
      const { title, body } = alertText(subject);
      expect(`${title} ${body}`).not.toMatch(/guarantee|safe|certain|sure/i);
    }
  });
});
