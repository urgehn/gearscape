import { describe, expect, it } from 'vitest';
import { alertBanner, alertsAfter, alertsLeft, recentAlerts } from '../../../src/renderer/components/trading/tradeAlert.js';
import { toString } from '../../../src/renderer/html.js';
import { alertOf } from '../../../src/shared/trading/alerts.js';

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const ID = 'hash:1';
const textOf = (safe) => toString(safe).replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

const flip = { id: 1, name: 'Dragon claws', icon: 'Dragon claws.png', buy: 40_000_000, sell: 42_000_000, netPerUnit: 1_160_000, quantity: 6, capital: 240_000_000, roi: 0.029, expectedProfit: 3_200_000, potentialProfit: 6_960_000, volumePerHour: { low: 20, high: 24 }, riskLevel: { level: 'medium', why: 'One side is thin.' }, why: ['It leaves 1,160,000 gp on each.'] };
const falling = { id: 2, kind: 'falling', name: 'Virtus robe top', icon: null, fall: 0.12, before: 100, price: 88, buy: null, sell: null, netPerUnit: null, quantity: null, capital: null, roi: null, expectedProfit: null, potentialProfit: null, volumePerHour: { low: 4, high: 5 }, riskLevel: { level: 'high', why: 'Why it fell is not in the prices.' }, why: ['It fell 12%.', 'It is still falling, and that is not a reason to buy.'] };
const steady = { ...flip, id: 3, kind: 'steady', name: 'Bandos chestplate', fall: 0.15, before: 100, price: 85, riskLevel: { level: 'high', why: 'It can fall again.' } };
const payload = (subject, at = NOW - 2 * MINUTE) => ({ accountId: ID, alert: alertOf(subject, at) });

describe('the notice of a trade alert', () => {
  it('shows the item, both prices, the profit on each and in all, how many, the return, the volume, the risk and why', () => {
    const banner = alertBanner([payload(flip)], NOW);
    const said = textOf(banner);
    for (const part of ['Dragon claws: about 3.2M gp expected', 'Buy at 40,000,000 gp', 'Sell at 42,000,000 gp', 'Profit on each 1,160,000 gp after tax', 'Quantity 6', 'Expected profit about 3.2M', 'If everything fills 6.96M', 'ROI 2.9%', '20 sold, 24 bought', 'Risk Medium', 'It leaves 1,160,000 gp on each.', '2 min ago']) expect(said).toContain(part);
    expect(toString(banner)).toContain('images/Dragon_claws.png');
    expect(toString(banner)).toMatch(/data-action="trade-alert-open" data-item="1"/);
    expect(toString(banner)).toContain('data-action="dismiss-trade-alert"');
  });

  it('gives a price that falls no figure of a trade, and says it is no buy', () => {
    const said = textOf(alertBanner([payload(falling)], NOW));
    expect(said).toContain('Price drop, not a buy');
    expect(said).toContain('not a reason to buy');
    expect(said).not.toMatch(/Buy at|Sell at|Quantity|Expected profit|ROI|null|NaN/);
  });

  it('says of a recommended item that falls from where to where, and nothing it does not know', () => {
    const said = textOf(alertBanner([payload({ id: 4, kind: 'sinking', name: 'Air rune', icon: null, before: 1100, price: 990, fall: 0.1, since: NOW })], NOW));
    for (const part of ['Air rune is down 10% since it was recommended', 'Falling', 'From about 1,100 to 990 gp.']) expect(said).toContain(part);
    expect(said).not.toMatch(/Buy at|Quantity|Traded per hour|Risk|null|NaN|undefined/);
  });

  it('calls one that has steadied a possible buy of high risk, with what is counted on beside what it can be', () => {
    const said = textOf(alertBanner([payload(steady)], NOW));
    for (const part of ['Possible buy', 'Expected profit about 3.2M', 'If it climbs halfway back 6.96M', 'Risk High']) expect(said).toContain(part);
  });

  it('is of the newest alone, and leads to the others', () => {
    const banner = toString(alertBanner([payload(flip), payload(falling), payload(steady)], NOW));
    expect(banner.match(/class="trade-alert"/g)).toHaveLength(1);
    expect(banner).toMatch(/data-action="trade-alert-list">2 more</);
    expect(toString(alertBanner([payload(flip)], NOW))).not.toContain('trade-alert-list');
  });

  it('is nothing without an alert', () => {
    for (const none of [[], undefined, null]) expect(alertBanner(none, NOW)).toBe('');
    expect(textOf(recentAlerts([], NOW))).toContain('None since PvMCore was started.');
  });
});

describe('the alerts after an event', () => {
  it('has the new one first, for the account in use alone', () => {
    const [first, second] = [payload(flip), payload(steady)];
    expect(alertsAfter([first], second, ID)).toEqual([second, first]);
    for (const [event, account] of [[second, 'hash:2'], [second, null], [{ accountId: ID }, ID], [undefined, ID]]) expect(alertsAfter([first], event, account)).toEqual([first]);
  });

  // The player did what it said. What warns of a price stays, also of an item they have an offer for.
  it('no longer has the one that said to buy what there is an offer for now', () => {
    const [buy, climb, warning] = [payload(flip), payload(steady), payload(falling)];
    const all = [buy, climb, warning];
    expect(alertsLeft(all, [flip.id])).toEqual([climb, warning]);
    expect(alertsLeft(all, [steady.id, falling.id])).toEqual([buy, warning]);
    for (const none of [[], [99], undefined, null]) expect(alertsLeft(all, none)).toEqual(all);
    expect(alertsLeft([], [flip.id])).toEqual([]);
  });

  it('holds twenty at the most', () => {
    const many = Array.from({ length: 25 }, (_, i) => payload(flip, NOW + i)).reduce((shown, event) => alertsAfter(shown, event, ID), []);
    expect(many).toHaveLength(20);
    expect(many[0].alert.at).toBe(NOW + 24);
  });
});
