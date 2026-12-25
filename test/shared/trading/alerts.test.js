import { describe, expect, it } from 'vitest';
import { ALERT_DEFAULTS, ALERT_MINUTES, alertText, isAlertSettings, readAlertSettings, tradesToTell } from '../../../src/shared/trading/alerts.js';

const HOUR = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const trade = (id, over = {}) => ({
  id,
  name: `Item ${id}`,
  buy: 1000,
  sell: 1100,
  quantity: 50,
  netPerUnit: 78,
  roi: 0.078,
  expectedProfit: 100_000,
  volumePerHour: { low: 900, high: 700 },
  profitConfidence: { level: 'high', factors: [] },
  fillConfidence: { level: 'medium', factors: [] },
  confidence: 'medium',
  freshness: { highAgeMs: 4 * 60_000, lowAgeMs: 90_000 },
  risks: ['Prices can move before your offers fill.'],
  ...over,
});
const settings = (over) => ({ ...ALERT_DEFAULTS, enabled: true, ...over });
const ids = (trades, over, told = {}, now = NOW) => tradesToTell(trades, settings(over), told, now).map(({ id }) => id);

describe('alert settings', () => {
  it('are off until the player turns them on', () => {
    expect(ALERT_DEFAULTS).toEqual({ enabled: false, minutes: 30, minProfit: 0, minRoi: 0, minConfidence: 'medium', minVolume: 0 });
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

  it('not the same trade again within four hours', () => {
    const told = { 1: { at: NOW, expectedProfit: 100_000 } };
    expect(ids([trade(1)], {}, told, NOW + 4 * HOUR - 1)).toEqual([]);
    expect(ids([trade(1)], {}, told, NOW + 4 * HOUR)).toEqual([1]);
  });

  it('sooner when it has become a quarter better', () => {
    const told = { 1: { at: NOW, expectedProfit: 100_000 } };
    expect(ids([trade(1, { expectedProfit: 124_999 })], {}, told, NOW + HOUR)).toEqual([]);
    expect(ids([trade(1, { expectedProfit: 125_000 })], {}, told, NOW + HOUR)).toEqual([1]);
  });

  it('again where the clock was set back past what was told', () => {
    expect(ids([trade(1)], {}, { 1: { at: NOW + HOUR, expectedProfit: 100_000 } }, NOW)).toEqual([1]);
  });
});

describe('the words of an alert', () => {
  it('name the item, the profit, both prices, both confidences, the volume, the age and the main risk', () => {
    const { title, body } = alertText(trade(1, { risks: ['One side trades far more than the other.', 'Prices can move before your offers fill.'] }));
    expect(title).toBe('Item 1: about 100,000 gp expected');
    expect(body.split('\n')).toEqual([
      'Buy 50 at 1,000 or less, sell at 1,100.',
      'Profit confidence high, fill confidence medium.',
      'About 700 trades an hour. Last trades up to 4 min old.',
      'Risk: One side trades far more than the other.',
    ]);
  });

  it('never call a trade safe or certain', () => {
    const { title, body } = alertText(trade(1));
    expect(`${title} ${body}`).not.toMatch(/guarantee|safe|certain|sure/i);
  });
});
