// What the player reads of their records. GearScape sees the Grand Exchange only while it is open, and nothing of it is held against
// the game's own list, so nowhere may it say that all of it is there.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { intro } from '../../src/renderer/components/trading/intro.js';
import { myTrades } from '../../src/renderer/components/trading/myTrades.js';
import { toString } from '../../src/renderer/html.js';
import bank from '../../src/renderer/views/bank.js';
import help from '../../src/renderer/views/help.js';
import { alertText } from '../../src/shared/portfolio/alerts.js';
import releases from '../../src/shared/releases.json' with { type: 'json' };
import { ASSISTANT_SAMPLES } from './views/geTradingAssistantSamples.js';
import { PORTFOLIO_SAMPLES } from './views/portfolioSamples.js';
import { NOW } from './views/samples.js';

const COMPLETE = /\b(all|every one) of your (trades|purchases|offers|sales)\b|\ball your trades\b|\bcomplete (record|list|history|books?)\b|\bnever miss/i;

const read = (markup) => toString(markup).replace(/<[^>]*>/g, ' ').replaceAll('&#39;', "'").replace(/\s+/g, ' ');
const news = [
  { key: 'a', name: 'Abyssal whip', kinds: ['fall', 'idle'], gp: -500_000, share: -0.25, value: 1_500_000 },
  { key: 'b', name: 'Dragon claws', kinds: ['idle'], gp: null, share: null, value: 80_000_000 },
];

const PAGES = {
  Help: () => [read(help.render(null, { now: NOW }))],
  'the page of an item in Bank': () => PORTFOLIO_SAMPLES().filter(({ item }) => item).map((page) => read(bank.render(page, { now: NOW, gear: page.item.key }))),
  'My Trades': () => ASSISTANT_SAMPLES.filter(({ trades }) => trades).map(({ trades }) => read(myTrades(trades, { now: NOW }))),
  'the introduction of GE Trading': () => [read(intro())],
  'the notifications of Bank': () => [news, ...news.map((one) => [one])].map((found) => Object.values(alertText(found)).join(' ')),
  'README.md and the page on your data': () => ['README.md', 'docs/YOUR-DATA.md'].map((file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').replace(/\s+/g, ' ')),
  'the newest release': () => [releases[0].changes.join(' ')],
};

describe('no page calls the records complete', () => {
  it.each(Object.keys(PAGES))('%s', (name) => {
    const texts = PAGES[name]();
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) {
      expect(text.length).toBeGreaterThan(20);
      expect(text).not.toMatch(COMPLETE);
    }
  });
});
